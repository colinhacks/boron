import { MAX_LINES } from "../core/document.ts";
import { HIGHLIGHT_LANGUAGES } from "../core/highlight.ts";
import { DEFAULT_THEME, THEMES } from "../core/themes.ts";
import { BACKGROUNDS, DEFAULT_BACKGROUND_ID, TRANSPARENT_ID } from "../export/background.ts";
import { ASPECT_PRESETS, DEFAULT_FRAME, MAX_TITLE_LENGTH } from "../export/layout.ts";
import { EXPORT_SCALE, IMAGE_FORMATS, type ImageFormat } from "../export/formats.ts";
import { PARAM } from "../wire.ts";

export const API_VERSION = 1;
export const DEFAULT_BASE_URL = "https://boron.sh";

export const FORMAT_CONTENT_TYPES: Readonly<Record<ImageFormat, string>> = {
  png: "image/png",
  svg: "image/svg+xml; charset=utf-8",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

export const API_LIMITS = {
  /** Maximum raw input bytes accepted on GET `text` or POST body. */
  maxInputBytes: 512 * 1024,
  /** Maximum lines rendered per document. */
  maxLines: MAX_LINES,
  /** Maximum query URL length before callers should switch to POST. */
  maxQueryUrlLength: 8000,
  /** Minimum and maximum raster scale factor. */
  minScale: 0.5,
  maxScale: 3,
  /** Maximum total raster pixels (`width * height`) per render. */
  maxOutputPixels: 32_000_000,
} as const;

export interface ApiParameterDoc {
  name: string;
  cliFlag?: string;
  type: "string" | "number" | "boolean" | "enum";
  values?: readonly string[];
  min?: number;
  max?: number;
  default?: string | number | boolean | null;
  description: string;
}

export interface ApiDocsSchema {
  name: "boron";
  version: number;
  baseUrl: string;
  endpoints: {
    render: string;
    renderWithExt: string;
    docs: string;
  };
  methods: readonly string[];
  parameters: readonly ApiParameterDoc[];
  themes: readonly { id: string; name: string }[];
  backdrops: readonly { id: string; name: string }[];
  languages: readonly { id: string; label: string }[];
  aspects: readonly { id: string; label: string; width: number; height: number }[];
  formats: readonly { id: ImageFormat; label: string; extension: string; contentType: string }[];
  responseHeaders: Readonly<Record<string, string>>;
  limits: typeof API_LIMITS;
  examples: readonly { title: string; command: string }[];
}

/**
 * Structured API specification generated live from Boron's own registries
 * (`THEMES`, `BACKGROUNDS`, `HIGHLIGHT_LANGUAGES`, `ASPECT_PRESETS`, `PARAM`).
 *
 * Keeping this derived rather than hand-written means a new theme, backdrop or
 * language appears in `/api/docs` and `boron docs` automatically.
 */
export function buildApiDocs(baseUrl: string = DEFAULT_BASE_URL): ApiDocsSchema {
  const origin = baseUrl.replace(/\/+$/, "");
  const themeIds = THEMES.map((theme) => theme.id);
  const backdropIds = [...BACKGROUNDS.map((background) => background.id), TRANSPARENT_ID];
  const languageIds = ["auto", "ansi", ...HIGHLIGHT_LANGUAGES.map((language) => language.id)];
  const aspectIds = ASPECT_PRESETS.map((preset) => preset.id);
  const formatIds = IMAGE_FORMATS.map((format) => format.id);

  return {
    name: "boron",
    version: API_VERSION,
    baseUrl: origin,
    endpoints: {
      render: `${origin}/api/render`,
      renderWithExt: `${origin}/api/render.{png|svg|jpg|webp}`,
      docs: `${origin}/api/docs`,
    },
    methods: ["GET", "POST"],
    parameters: [
      {
        name: "text",
        type: "string",
        description:
          "Raw URL-encoded terminal output (ANSI escapes kept) or source code on GET. On POST, send raw text in the request body or JSON `{ text }`.",
      },
      {
        name: PARAM.content,
        type: "string",
        description:
          "Boron share-link encoded payload (`z<base64url raw DEFLATE>` or `u<base64url UTF-8>`). Lets any `boron.sh/?...` share link render directly by changing the path to `/api/render`.",
      },
      {
        name: "format",
        cliFlag: "--format, -f",
        type: "enum",
        values: formatIds,
        default: "png",
        description: "Output image format (`jpg` is accepted as an alias for `jpeg`). Also inferred from `/api/render.<ext>`.",
      },
      {
        name: "scale",
        cliFlag: "--scale",
        type: "number",
        min: API_LIMITS.minScale,
        max: API_LIMITS.maxScale,
        default: EXPORT_SCALE,
        description: "Raster scale factor for PNG, JPEG and WebP (ignored for SVG).",
      },
      {
        name: PARAM.theme,
        cliFlag: "--theme, -t",
        type: "enum",
        values: themeIds,
        default: DEFAULT_THEME.id,
        description: "Terminal color palette. Unknown values fall back to the default.",
      },
      {
        name: PARAM.backdrop,
        cliFlag: "--backdrop, -b",
        type: "string",
        values: [
          ...backdropIds,
          "<hue>:<pastel|vivid|deep>[:<0-180>]",
          "solid:<id>[:<pastel|vivid|deep>]",
          "#rrggbb",
          "#rrggbb,#rrggbb[@angle]",
        ],
        default: DEFAULT_BACKGROUND_ID,
        description:
          "Named backdrop gradient (rainbow hues accept optional `:pastel`/`:vivid`/`:deep` tone and `:0`–`:180` hue spread, default vivid at 90°), `solid:<id>` flat preset, `none` for transparent, `#rrggbb` flat fill, or `#rrggbb,#rrggbb[,...][@angle]` custom gradient.",
      },
      {
        name: "language",
        cliFlag: "--language, -l",
        type: "enum",
        values: languageIds,
        default: "ansi",
        description:
          "Syntax highlighting mode: `ansi` preserves input colors, `auto` detects and highlights uncolored code, or pass a language id to force highlighting.",
      },
      {
        name: PARAM.columns,
        cliFlag: "--columns, -w",
        type: "string",
        min: 1,
        max: 400,
        default: DEFAULT_FRAME.columns,
        description:
          "Terminal width in columns (1–400), or `auto` to size to the widest line (clamped 80–400). Longer lines wrap cleanly.",
      },
      {
        name: PARAM.title,
        cliFlag: "--title",
        type: "string",
        max: MAX_TITLE_LENGTH,
        default: "",
        description: "Centered window title shown in the title bar (up to 200 characters).",
      },
      {
        name: PARAM.titleBar,
        cliFlag: "--title-bar / --no-title-bar",
        type: "boolean",
        default: DEFAULT_FRAME.showChrome,
        description: "Show macOS-style window title bar (`1`/`true`/`yes`/`on` or `0`/`false`/`no`/`off`; `title-bar` alias accepted).",
      },
      {
        name: PARAM.aspect,
        cliFlag: "--aspect",
        type: "enum",
        values: aspectIds,
        default: null,
        description:
          "Pin output to a fixed social-card canvas (`og` 1200×630, `square` 1080×1080, `wide` 1920×1080), scaling the window to fit. Omit to size to content.",
      },
      {
        name: PARAM.padding,
        cliFlag: "--padding",
        type: "number",
        min: 0,
        max: 400,
        default: DEFAULT_FRAME.framePadding,
        description: "Padding in px around the terminal window (ignored when `aspect` is set).",
      },
      {
        name: PARAM.radius,
        cliFlag: "--radius",
        type: "number",
        min: 0,
        max: 200,
        default: DEFAULT_FRAME.radius,
        description: "Window corner radius in px.",
      },
      {
        name: PARAM.shadow,
        cliFlag: "--shadow",
        type: "number",
        min: 0,
        max: 100,
        default: DEFAULT_FRAME.shadowStrength,
        description: "Drop shadow strength (0 disables the shadow).",
      },
      {
        name: PARAM.version,
        type: "number",
        default: 1,
        description: "Share-link wire format version (currently `1`).",
      },
    ],
    themes: THEMES.map((theme) => ({ id: theme.id, name: theme.name })),
    backdrops: [
      ...BACKGROUNDS.map((background) => ({ id: background.id, name: background.name })),
      { id: TRANSPARENT_ID, name: "Transparent" },
    ],
    languages: HIGHLIGHT_LANGUAGES.map((language) => ({ id: language.id, label: language.label })),
    aspects: ASPECT_PRESETS.map((preset) => ({
      id: preset.id,
      label: preset.label,
      width: preset.width,
      height: preset.height,
    })),
    formats: IMAGE_FORMATS.map((format) => ({
      id: format.id,
      label: format.label,
      extension: format.extension,
      contentType: FORMAT_CONTENT_TYPES[format.id],
    })),
    responseHeaders: {
      "Content-Type": "Image MIME type (`image/png`, `image/svg+xml; charset=utf-8`, `image/jpeg`, `image/webp`).",
      "X-Boron-Link": "Shareable `boron.sh` URL that reopens this exact rendered picture in the editor (omitted when >7.5 KB).",
      "X-Boron-Width": "Rendered pixel width.",
      "X-Boron-Height": "Rendered pixel height.",
      "Cache-Control":
        "CDN-cached on GET (`public, max-age=3600, s-maxage=31536000, stale-while-revalidate=86400`; auto-purged on deploy); `no-store` on POST.",
    },
    limits: API_LIMITS,
    examples: [
      {
        title: "GET with raw text (CDN-cached, great for Markdown <img>)",
        command: `curl -sS -G "${origin}/api/render.png" --data-urlencode $'$ npm test\\n\\e[32m✓\\e[0m 42 passed' -d theme=dracula -d title="npm test" -o out.png`,
      },
      {
        title: "POST raw ANSI piped straight from a command (no URL length limit)",
        command: `FORCE_COLOR=1 git log --oneline -8 | curl -sS -X POST --data-binary @- "${origin}/api/render?theme=tokyo-night&columns=auto&title=git+log" -o git-log.png`,
      },
      {
        title: "POST JSON with syntax highlighting as SVG",
        command: `curl -sS -X POST "${origin}/api/render" -H "Content-Type: application/json" -d '{"text":"export const greet = (name: string) => \`hi \${name}\`;","language":"typescript","format":"svg","theme":"catppuccin-mocha"}' -o greet.svg`,
      },
      {
        title: "Render any boron.sh share link directly",
        command: `# Replace https://boron.sh/?... with ${origin}/api/render?...`,
      },
      {
        title: "Use the boron CLI (`npm i -g boron-cli` or `npx boron-cli`)",
        command: `FORCE_COLOR=1 pnpm test | npx boron-cli -o test.png --theme dracula --title "pnpm test"`,
      },
    ],
  };
}

/** Crisp plain-text / Markdown reference rendered from `buildApiDocs`. */
export function formatApiDocsText(docs: ApiDocsSchema): string {
  const lines: string[] = [
    `Boron Screenshot API (v${docs.version})`,
    `${docs.baseUrl}`,
    "",
    "Endpoints",
    `  GET  ${docs.endpoints.render}              Render screenshot from query params (CDN-cached)`,
    `  GET  ${docs.endpoints.renderWithExt}  Same as above, with format inferred from extension`,
    `  POST ${docs.endpoints.render}              Render from raw text/ANSI body or JSON (no URL length cap)`,
    `  GET  ${docs.endpoints.docs}                This documentation (?format=json or Accept: application/json for schema)`,
    "",
    "Parameters",
  ];

  for (const param of docs.parameters) {
    const cli = param.cliFlag ? `  [${param.cliFlag}]` : "";
    const def = param.default !== undefined && param.default !== null && param.default !== "" ? ` (default: ${param.default})` : "";
    const range =
      param.min !== undefined && param.max !== undefined
        ? ` [${param.min}–${param.max}]`
        : param.max !== undefined
          ? ` [max ${param.max}]`
          : "";
    lines.push(`  ${param.name}${cli}${range}${def}`);
    lines.push(`    ${param.description}`);
    if (param.values && param.values.length > 0) {
      lines.push(`    values: ${param.values.join(", ")}`);
    }
  }

  lines.push(
    "",
    "Themes",
    `  ${docs.themes.map((t) => `${t.id} (${t.name})`).join(", ")}`,
    "",
    "Backdrops",
    `  ${docs.backdrops.map((b) => `${b.id} (${b.name})`).join(", ")}, <hue>:<pastel|vivid|deep>[:<0-180>], solid:<id>[:<tone>], #rrggbb, or #rrggbb,#rrggbb[@angle]`,
    "",
    "Languages",
    `  auto, ansi, ${docs.languages.map((l) => l.id).join(", ")}`,
    "",
    "Aspect Presets",
    `  ${docs.aspects.map((a) => `${a.id} (${a.width}x${a.height}, ${a.label})`).join(", ")}`,
    "",
    "Response Headers",
    ...Object.entries(docs.responseHeaders).map(([k, v]) => `  ${k}: ${v}`),
    "",
    "Limits",
    `  max input: ${Math.round(docs.limits.maxInputBytes / 1024)} KB · max lines: ${docs.limits.maxLines} · scale: ${docs.limits.minScale}–${docs.limits.maxScale} · max pixels: ${docs.limits.maxOutputPixels.toLocaleString("en-US")}`,
    "",
    "Examples",
  );

  for (const ex of docs.examples) {
    lines.push(`  # ${ex.title}`);
    lines.push(`  ${ex.command}`);
    lines.push("");
  }

  return lines.join("\n").trimEnd() + "\n";
}
