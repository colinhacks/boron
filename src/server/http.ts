import { hasAnsi, parseAnsi } from "../core/ansi.ts";
import { displayWidth } from "../core/cell-width.ts";
import { documentToRenderLines, parsedLinesToDocument } from "../core/document.ts";
import { HIGHLIGHT_LANGUAGES, autoHighlight, highlightToAnsi, isLanguageId } from "../core/highlight.ts";
import { toPlainText } from "../core/serialize.ts";
import { EXPORT_SCALE, IMAGE_FORMATS, type ImageFormat } from "../export/formats.ts";
import { buildShareUrl, decodeContent } from "../share.ts";
import { PARAM, fromSearchParams, fromWire } from "../wire.ts";
import type { Workspace } from "../workspace.ts";
import { API_LIMITS, DEFAULT_BASE_URL, buildApiDocs, formatApiDocsText } from "./docs.ts";
import { RenderLimitError, renderWorkspace } from "./render.ts";

const CORS_HEADERS: Readonly<Record<string, string>> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept",
  "Access-Control-Expose-Headers": "X-Boron-Link, X-Boron-Width, X-Boron-Height",
};

/** CSI and OSC sequences, then any other two-byte escape. None take a cell. */
const ANSI_ESCAPES = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-_]/g;
const TAB_STOP = 8;
const AUTO_MIN_COLUMNS = 80;
const AUTO_MAX_COLUMNS = 400;

/**
 * Maximum header length we are willing to emit for `X-Boron-Link`. Larger
 * documents produce huge fragment links that would exceed HTTP header caps.
 */
const MAX_LINK_HEADER_LENGTH = 7500;

export function handleOptionsRequest(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

function originOf(request: Request): string {
  try {
    const url = new URL(request.url);
    return url.origin === "null" ? DEFAULT_BASE_URL : url.origin;
  } catch {
    return DEFAULT_BASE_URL;
  }
}

function jsonError(status: number, error: string, extra?: Record<string, unknown>): Response {
  return new Response(JSON.stringify({ error, ...extra }), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function parseFormat(raw: string | null | undefined): ImageFormat | null {
  if (!raw) return "png";
  const normalized = raw.trim().toLowerCase();
  if (normalized === "jpg") return "jpeg";
  const match = IMAGE_FORMATS.find((candidate) => candidate.id === normalized);
  return match ? match.id : null;
}

function parseScale(raw: string | number | null | undefined): number | null {
  if (raw === undefined || raw === null || raw === "") return EXPORT_SCALE;
  const value = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(value) || value < API_LIMITS.minScale || value > API_LIMITS.maxScale) {
    return null;
  }
  return value;
}

function visibleLineWidth(line: string): number {
  const stripped = line.replace(ANSI_ESCAPES, "");
  if (!stripped.includes("\t")) return displayWidth(stripped);
  let width = 0;
  for (const part of stripped.split("\t")) {
    if (width > 0) width += TAB_STOP - (width % TAB_STOP);
    width += displayWidth(part);
  }
  return width;
}

/** Auto column width matching `skills/boron/scripts/link.mjs`, using cell widths. */
export function computeAutoColumns(text: string): number {
  let widest = 0;
  for (const line of text.split(/\r?\n/)) {
    const width = visibleLineWidth(line);
    if (width > widest) widest = width;
  }
  return Math.min(AUTO_MAX_COLUMNS, Math.max(AUTO_MIN_COLUMNS, widest));
}

async function readTextLimited(request: Request, maxBytes: number): Promise<string> {
  const contentLength = request.headers.get("content-length");
  if (contentLength) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new PayloadTooLargeError(`Request body exceeds ${maxBytes} bytes`);
    }
  }
  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > maxBytes) {
    throw new PayloadTooLargeError(`Request body exceeds ${maxBytes} bytes`);
  }
  return new TextDecoder().decode(buffer);
}

class PayloadTooLargeError extends Error {}

interface RenderInput {
  rawText: string;
  isWireContent: boolean;
  params: URLSearchParams;
  formatRaw: string | null;
  scaleRaw: string | number | null;
  languageRaw: string | null;
}

function setIfDefined(params: URLSearchParams, key: string, value: unknown): void {
  if (value === undefined || value === null) return;
  params.set(key, String(value));
}

async function parseRequest(request: Request): Promise<RenderInput | Response> {
  const url = new URL(request.url);
  const params = new URLSearchParams(url.searchParams);

  // Accept kebab-case `title-bar` as a forgiving alias for `titleBar`.
  if (!params.has(PARAM.titleBar) && params.has("title-bar")) {
    params.set(PARAM.titleBar, params.get("title-bar")!);
  }

  let formatRaw = params.get("format");
  let scaleRaw: string | number | null = params.get("scale");
  let languageRaw = params.get("language");

  if (request.method === "GET") {
    const encoded = params.get(PARAM.content);
    const plain = params.get("text");

    if (encoded !== null) {
      const decoded = await decodeContent(encoded);
      if (decoded === null) {
        return jsonError(
          400,
          `Invalid "${PARAM.content}" parameter — expected a share-link payload (z<deflate> or u<base64url>). Pass raw text via ?text=... instead.`,
          { docs: `${originOf(request)}/api/docs` },
        );
      }
      if (new TextEncoder().encode(decoded).byteLength > API_LIMITS.maxInputBytes) {
        return jsonError(413, `Decoded content exceeds maximum size of ${API_LIMITS.maxInputBytes} bytes.`);
      }
      return { rawText: decoded, isWireContent: true, params, formatRaw, scaleRaw, languageRaw };
    }

    if (plain !== null) {
      if (new TextEncoder().encode(plain).byteLength > API_LIMITS.maxInputBytes) {
        return jsonError(413, `Input text exceeds maximum size of ${API_LIMITS.maxInputBytes} bytes.`);
      }
      return {
        rawText: plain.replace(/[\r\n]+$/, ""),
        isWireContent: false,
        params,
        formatRaw,
        scaleRaw,
        languageRaw,
      };
    }

    return jsonError(
      400,
      `Missing input: pass ?text=<string>, ?${PARAM.content}=<encoded>, or POST raw text / JSON to /api/render.`,
      { docs: `${originOf(request)}/api/docs` },
    );
  }

  if (request.method === "POST") {
    let bodyText: string;
    try {
      bodyText = await readTextLimited(request, API_LIMITS.maxInputBytes);
    } catch (error) {
      if (error instanceof PayloadTooLargeError) {
        return jsonError(413, error.message);
      }
      return jsonError(400, "Could not read request body.");
    }

    const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
    if (contentType.includes("application/json")) {
      let json: unknown;
      try {
        json = JSON.parse(bodyText);
      } catch {
        return jsonError(400, "Invalid JSON request body.");
      }
      if (typeof json !== "object" || json === null || Array.isArray(json)) {
        return jsonError(400, "JSON body must be an object.");
      }
      const record = json as Record<string, unknown>;

      // Merge JSON fields into params (JSON overrides query params when both appear).
      setIfDefined(params, PARAM.theme, record.theme);
      setIfDefined(params, PARAM.backdrop, record.backdrop);
      setIfDefined(params, PARAM.padding, record.padding);
      setIfDefined(params, PARAM.radius, record.radius);
      setIfDefined(params, PARAM.titleBar, record.titleBar ?? record["title-bar"]);
      setIfDefined(params, PARAM.title, record.title);
      setIfDefined(params, PARAM.shadow, record.shadow);
      setIfDefined(params, PARAM.columns, record.columns);
      setIfDefined(params, PARAM.aspect, record.aspect);
      setIfDefined(params, PARAM.syntax, record.syntax);
      if (record.format !== undefined) formatRaw = String(record.format);
      if (record.scale !== undefined) {
        scaleRaw = typeof record.scale === "number" ? record.scale : String(record.scale);
      }
      if (record.language !== undefined) languageRaw = String(record.language);

      const textField = record.text ?? record.content;
      if (typeof textField !== "string") {
        return jsonError(400, 'JSON body must include a string "text" or "content" field.', {
          docs: `${originOf(request)}/api/docs`,
        });
      }
      return {
        rawText: textField.replace(/[\r\n]+$/, ""),
        isWireContent: false,
        params,
        formatRaw,
        scaleRaw,
        languageRaw,
      };
    }

    return {
      rawText: bodyText.replace(/[\r\n]+$/, ""),
      isWireContent: false,
      params,
      formatRaw,
      scaleRaw,
      languageRaw,
    };
  }

  return jsonError(405, `Method ${request.method} not allowed. Use GET or POST.`);
}

function applyLanguage(workspace: Workspace, rawText: string, languageRaw: string | null): Workspace | Response {
  if (!languageRaw) return workspace;
  const language = languageRaw.trim().toLowerCase();
  if (language === "" || language === "ansi") return workspace;

  if (language === "auto") {
    if (hasAnsi(rawText)) return { ...workspace, highlight: "ansi" };
    const plain = toPlainText(documentToRenderLines(workspace.document));
    const detected = autoHighlight(plain);
    if (!detected) return workspace;
    const document = parsedLinesToDocument(parseAnsi(detected.ansi, { trimTrailing: false }));
    return { ...workspace, document, highlight: detected.language };
  }

  if (!isLanguageId(language)) {
    const valid = ["auto", "ansi", ...HIGHLIGHT_LANGUAGES.map(({ id }) => id)].join(", ");
    return jsonError(400, `Unknown language "${languageRaw}", expected one of: ${valid}`);
  }

  const plain = toPlainText(documentToRenderLines(workspace.document));
  const document = parsedLinesToDocument(parseAnsi(highlightToAnsi(plain, language), { trimTrailing: false }));
  return { ...workspace, document, highlight: language };
}

export async function handleRenderRequest(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return handleOptionsRequest();

  const parsed = await parseRequest(request);
  if (parsed instanceof Response) return parsed;

  const format = parseFormat(parsed.formatRaw);
  if (!format) {
    return jsonError(
      400,
      `Unknown format "${parsed.formatRaw}", expected one of: ${IMAGE_FORMATS.map(({ id }) => id).join(", ")}`,
    );
  }

  const scale = parseScale(parsed.scaleRaw);
  if (scale === null) {
    return jsonError(
      400,
      `Invalid scale "${parsed.scaleRaw}", expected a number between ${API_LIMITS.minScale} and ${API_LIMITS.maxScale}.`,
    );
  }

  // Resolve `columns=auto` before handing off to `fromSearchParams` / `fromWire`.
  if (parsed.params.get(PARAM.columns)?.trim().toLowerCase() === "auto") {
    parsed.params.set(PARAM.columns, String(computeAutoColumns(parsed.rawText)));
  }

  const wire = fromSearchParams(parsed.params, parsed.rawText);
  if (!wire) {
    return jsonError(400, `Unsupported wire version "${parsed.params.get(PARAM.version)}". Expected version 1.`);
  }

  const baseWorkspace = fromWire(wire);
  if (!baseWorkspace) {
    return jsonError(400, "Could not parse workspace from request.");
  }

  const workspaceOrError = applyLanguage(baseWorkspace, parsed.rawText, parsed.languageRaw);
  if (workspaceOrError instanceof Response) return workspaceOrError;

  const workspace = workspaceOrError;

  try {
    const origin = originOf(request);
    const [rendered, link] = await Promise.all([
      renderWorkspace(workspace, { format, scale }),
      buildShareUrl(workspace, `${origin}/`),
    ]);

    const headers: Record<string, string> = {
      ...CORS_HEADERS,
      "Content-Type": rendered.contentType,
      "X-Boron-Width": String(rendered.width),
      "X-Boron-Height": String(rendered.height),
      "Cache-Control":
        request.method === "GET"
          ? "public, max-age=3600, s-maxage=31536000, stale-while-revalidate=86400"
          : "no-store",
    };
    if (link.length <= MAX_LINK_HEADER_LENGTH) {
      headers["X-Boron-Link"] = link;
    }

    return new Response(rendered.bytes as BodyInit, { status: 200, headers });
  } catch (error) {
    if (error instanceof RenderLimitError) {
      return jsonError(413, error.message);
    }
    const message = error instanceof Error ? error.message : "Render failed";
    return jsonError(500, message);
  }
}

export function handleDocsRequest(request: Request): Response {
  if (request.method === "OPTIONS") return handleOptionsRequest();

  const url = new URL(request.url);
  const origin = originOf(request);
  const docs = buildApiDocs(origin);

  const formatParam = url.searchParams.get("format")?.trim().toLowerCase();
  const accept = (request.headers.get("accept") ?? "").toLowerCase();
  const wantsJson =
    formatParam === "json" ||
    (formatParam !== "text" && formatParam !== "txt" && accept.includes("application/json"));

  const headers: Record<string, string> = {
    ...CORS_HEADERS,
    "Cache-Control": "public, max-age=300, s-maxage=3600",
    Vary: "Accept",
  };

  if (wantsJson) {
    return new Response(JSON.stringify(docs, null, 2) + "\n", {
      status: 200,
      headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
    });
  }

  return new Response(formatApiDocsText(docs), {
    status: 200,
    headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" },
  });
}
