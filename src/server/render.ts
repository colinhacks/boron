import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import encodeJpeg, { init as initJpeg } from "@jsquash/jpeg/encode.js";
import webpEncFactory from "@jsquash/webp/codec/enc/webp_enc.js";
import { defaultOptions as webpDefaultOptions } from "@jsquash/webp/meta.js";
import decompressWoff2 from "wawoff2/decompress.js";
import { documentToRenderLines } from "../core/document.ts";
import { themeById } from "../core/themes.ts";
import { themedBackground } from "../export/backdrop.ts";
import { backgroundById } from "../export/background.ts";
import {
  BUNDLED_FONT_INTERNAL_NAME,
  FONT_FACES,
  FONT_NAME,
  ICON_FONT_FILE,
  ICON_FONT_NAME,
  ICON_WEIGHT_RANGE,
  fontFaceRule,
  fontUsageFor,
  type FontFaceSpec,
  type FontUsage,
} from "../export/font-meta.ts";
import { EXPORT_SCALE, type ImageFormat } from "../export/formats.ts";
import { computeLayout } from "../export/layout.ts";
import { buildOps, textOps } from "../export/paint.ts";
import type { Scene } from "../export/scene.ts";
import { buildSvg } from "../export/svg-core.ts";
import type { Workspace } from "../workspace.ts";
import { API_LIMITS, FORMAT_CONTENT_TYPES } from "./docs.ts";

const require = createRequire(import.meta.url);

/**
 * Static literal URLs for every bundled `.woff2` file so Vercel's Node File
 * Trace (`@vercel/nft`) can discover them statically, paired with `includeFiles`
 * in `vercel.json` as a fallback.
 */
const FONT_URLS: Readonly<Record<string, URL>> = {
  "boron-mono-400-normal.woff2": new URL("../assets/fonts/boron-mono-400-normal.woff2", import.meta.url),
  "boron-mono-400-italic.woff2": new URL("../assets/fonts/boron-mono-400-italic.woff2", import.meta.url),
  "boron-mono-700-normal.woff2": new URL("../assets/fonts/boron-mono-700-normal.woff2", import.meta.url),
  "boron-mono-700-italic.woff2": new URL("../assets/fonts/boron-mono-700-italic.woff2", import.meta.url),
  "boron-icons.woff2": new URL("../assets/fonts/boron-icons.woff2", import.meta.url),
};

const fontBufferCache = new Map<string, Promise<Uint8Array>>();
const fontDataUrlCache = new Map<string, Promise<string>>();
const ttfPathCache = new Map<string, Promise<string>>();

function resolveFontPath(filename: string): string {
  // 1. Bundled alongside `api/_lib/http.mjs` in Vercel builds.
  const besideBundle = fileURLToPath(new URL(`./fonts/${filename}`, import.meta.url));
  if (existsSync(besideBundle)) return besideBundle;

  // 2. Static source path when running directly from `src/server/render.ts`.
  const url = FONT_URLS[filename];
  if (url) {
    const resolved = fileURLToPath(url);
    if (existsSync(resolved)) return resolved;
  }

  // 3. Process-cwd fallbacks for Vercel `includeFiles`.
  const apiFonts = path.join(process.cwd(), "api", "_lib", "fonts", filename);
  if (existsSync(apiFonts)) return apiFonts;
  return path.join(process.cwd(), "src", "assets", "fonts", filename);
}

function readFontBytes(filename: string): Promise<Uint8Array> {
  let pending = fontBufferCache.get(filename);
  if (!pending) {
    pending = readFile(resolveFontPath(filename)).then((buf) => new Uint8Array(buf));
    fontBufferCache.set(filename, pending);
  }
  return pending;
}

function readFontDataUrl(filename: string): Promise<string> {
  let pending = fontDataUrlCache.get(filename);
  if (!pending) {
    pending = readFontBytes(filename).then(
      (bytes) => `data:font/woff2;base64,${Buffer.from(bytes).toString("base64")}`,
    );
    fontDataUrlCache.set(filename, pending);
  }
  return pending;
}

/**
 * Rewrites the OpenType `name` table family records (`nameID` 1 and 16) in a
 * decompressed `.ttf` buffer so `resvg`'s `fontdb` sees `"Boron Mono"` for the
 * four text faces and `"Boron Icons"` for the Nerd Font PUA face.
 *
 * Without distinct family names, both `boron-mono-400-normal` and `boron-icons`
 * report `"JetBrainsMono NFM"` / `Regular`, so `resvg` never falls back from
 * the text face into the icon face and draws `.notdef` boxes instead of icons.
 */
function renameTtfFamily(ttfBytes: Uint8Array, familyName: string): Buffer {
  const buf = Buffer.from(ttfBytes);
  const numTables = buf.readUInt16BE(4);
  const tables: { tag: string; data: Buffer }[] = [];
  for (let i = 0; i < numTables; i++) {
    const off = 12 + i * 16;
    const tag = buf.subarray(off, off + 4).toString("ascii");
    const offset = buf.readUInt32BE(off + 8);
    const length = buf.readUInt32BE(off + 12);
    tables.push({ tag, data: Buffer.from(buf.subarray(offset, offset + length)) });
  }

  const nameTable = tables.find((table) => table.tag === "name");
  if (!nameTable) return buf;

  const d = nameTable.data;
  const count = d.readUInt16BE(2);
  const strOff = d.readUInt16BE(4);
  const records: {
    platformID: number;
    encodingID: number;
    languageID: number;
    nameID: number;
    value: Buffer;
  }[] = [];

  for (let i = 0; i < count; i++) {
    const rec = 6 + i * 12;
    const platformID = d.readUInt16BE(rec);
    const encodingID = d.readUInt16BE(rec + 2);
    const languageID = d.readUInt16BE(rec + 4);
    const nameID = d.readUInt16BE(rec + 6);
    const length = d.readUInt16BE(rec + 8);
    const offset = d.readUInt16BE(rec + 10);
    let value: Buffer = Buffer.from(d.subarray(strOff + offset, strOff + offset + length));
    if (nameID === 1 || nameID === 16) {
      if (platformID === 3 || platformID === 0) {
        const utf16 = Buffer.alloc(familyName.length * 2);
        for (let j = 0; j < familyName.length; j++) utf16.writeUInt16BE(familyName.charCodeAt(j), j * 2);
        value = utf16;
      } else if (platformID === 1) {
        value = Buffer.from(familyName, "ascii");
      }
    }
    records.push({ platformID, encodingID, languageID, nameID, value });
  }

  const headerSize = 6 + records.length * 12;
  const newName = Buffer.alloc(headerSize + records.reduce((sum, r) => sum + r.value.length, 0));
  newName.writeUInt16BE(0, 0);
  newName.writeUInt16BE(records.length, 2);
  newName.writeUInt16BE(headerSize, 4);
  let cursor = headerSize;
  records.forEach((record, index) => {
    const rec = 6 + index * 12;
    newName.writeUInt16BE(record.platformID, rec);
    newName.writeUInt16BE(record.encodingID, rec + 2);
    newName.writeUInt16BE(record.languageID, rec + 4);
    newName.writeUInt16BE(record.nameID, rec + 6);
    newName.writeUInt16BE(record.value.length, rec + 8);
    newName.writeUInt16BE(cursor - headerSize, rec + 10);
    record.value.copy(newName, cursor);
    cursor += record.value.length;
  });
  nameTable.data = newName;

  const checksum = (data: Buffer): number => {
    let sum = 0;
    const padded = data.length % 4 ? Buffer.concat([data, Buffer.alloc(4 - (data.length % 4))]) : data;
    for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
    return sum;
  };

  let offset = 12 + tables.length * 16;
  const entries = tables.map((table) => {
    const pad = table.data.length % 4 ? 4 - (table.data.length % 4) : 0;
    const entry = { ...table, offset, paddedLength: table.data.length + pad };
    offset += entry.paddedLength;
    return entry;
  });

  const out = Buffer.alloc(offset);
  buf.subarray(0, 12).copy(out, 0);
  entries.forEach((entry, index) => {
    const off = 12 + index * 16;
    out.write(entry.tag, off, "ascii");
    out.writeUInt32BE(checksum(entry.data), off + 4);
    out.writeUInt32BE(entry.offset, off + 8);
    out.writeUInt32BE(entry.data.length, off + 12);
    entry.data.copy(out, entry.offset);
  });
  return out;
}

const TTF_CACHE_DIR = path.join(tmpdir(), "boron-ttf-v1");

/**
 * Decompresses one bundled `.woff2` face to a renamed `.ttf` file in `/tmp`
 * once per container / cold start so native `@resvg/resvg-js` can load it via
 * `fontFiles` in ~50ms per render without checking duplicate `.ttf` files into git.
 */
function ensureTtfFontFile(filename: string): Promise<string> {
  let pending = ttfPathCache.get(filename);
  if (!pending) {
    pending = (async () => {
      const target = path.join(TTF_CACHE_DIR, filename.replace(/\.woff2$/, ".ttf"));
      if (existsSync(target)) return target;

      await mkdir(TTF_CACHE_DIR, { recursive: true });
      const woff2Bytes = await readFontBytes(filename);
      const rawTtf = await decompressWoff2(Buffer.from(woff2Bytes));
      const familyName = filename === ICON_FONT_FILE ? ICON_FONT_NAME : FONT_NAME;
      const renamed = renameTtfFamily(rawTtf, familyName);

      const staged = `${target}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
      await writeFile(staged, renamed);
      await rename(staged, target);
      return target;
    })();
    ttfPathCache.set(filename, pending);
  }
  return pending;
}

async function embeddedFontCssFromDisk(usage: FontUsage<FontFaceSpec>): Promise<string> {
  const rules = await Promise.all(
    usage.faces.map(async (face) => fontFaceRule(FONT_NAME, await readFontDataUrl(face.file), face.style, face.weight)),
  );
  if (usage.icons) {
    rules.push(fontFaceRule(ICON_FONT_NAME, await readFontDataUrl(ICON_FONT_FILE), "normal", ICON_WEIGHT_RANGE));
  }
  return rules.join("\n");
}

function readWasmFile(resolvePath: () => string, fallbackRelative: string): Promise<Buffer> {
  try {
    return readFile(resolvePath());
  } catch {
    return readFile(path.join(process.cwd(), "node_modules", fallbackRelative));
  }
}

interface RasterResult {
  width: number;
  height: number;
  pixels: Uint8Array;
  asPng(): Uint8Array;
}

type Rasterizer = (svg: string, fontFiles: string[]) => Promise<RasterResult>;

let rasterizerPromise: Promise<Rasterizer> | null = null;

/**
 * Prefer native `@resvg/resvg-js` (~40–80ms per 2x PNG with drop shadow, vs
 * several seconds in non-SIMD WASM), loading the decompressed `.ttf` faces
 * with distinct `"Boron Mono"` / `"Boron Icons"` family names. Falls back to
 * `@resvg/resvg-wasm` if no native binary exists for the host platform.
 */
function getRasterizer(): Promise<Rasterizer> {
  if (!rasterizerPromise) {
    rasterizerPromise = (async (): Promise<Rasterizer> => {
      try {
        const { Resvg } = await import("@resvg/resvg-js");
        return async (svg, fontFiles) => {
          const ttfPaths = await Promise.all(fontFiles.map(ensureTtfFontFile));
          const rendered = new Resvg(svg, {
            font: {
              fontFiles: ttfPaths,
              defaultFontFamily: FONT_NAME,
              loadSystemFonts: false,
            },
          }).render();
          return {
            width: rendered.width,
            height: rendered.height,
            pixels: rendered.pixels,
            asPng: () => new Uint8Array(rendered.asPng()),
          };
        };
      } catch {
        const { Resvg, initWasm } = await import("@resvg/resvg-wasm");
        const wasm = await readWasmFile(
          () => require.resolve("@resvg/resvg-wasm/index_bg.wasm"),
          "@resvg/resvg-wasm/index_bg.wasm",
        );
        await initWasm(wasm);
        return async (svg, fontFiles) => {
          const fontBuffers = await Promise.all(fontFiles.map(readFontBytes));
          const rendered = new Resvg(svg, {
            font: {
              fontBuffers,
              defaultFontFamily: BUNDLED_FONT_INTERNAL_NAME,
              loadSystemFonts: false,
            },
          }).render();
          return {
            width: rendered.width,
            height: rendered.height,
            pixels: rendered.pixels,
            asPng: () => rendered.asPng(),
          };
        };
      }
    })();
  }
  return rasterizerPromise;
}

let jpegReady: Promise<void> | null = null;
function ensureJpeg(): Promise<void> {
  if (!jpegReady) {
    jpegReady = readWasmFile(
      () => require.resolve("@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm"),
      "@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm",
    ).then(async (wasm) => {
      const compiled = await WebAssembly.compile(new Uint8Array(wasm));
      await (initJpeg as (mod: WebAssembly.Module) => Promise<void>)(compiled);
    });
  }
  return jpegReady;
}

interface WebpEncoderModule {
  encode(
    data: Uint8Array,
    width: number,
    height: number,
    options: typeof webpDefaultOptions,
  ): Uint8Array | null;
}

let webpReady: Promise<WebpEncoderModule> | null = null;
function ensureWebp(): Promise<WebpEncoderModule> {
  if (!webpReady) {
    webpReady = readWasmFile(
      () => require.resolve("@jsquash/webp/codec/enc/webp_enc.wasm"),
      "@jsquash/webp/codec/enc/webp_enc.wasm",
    ).then(async (wasm) => {
      const compiled = await WebAssembly.compile(new Uint8Array(wasm));
      return (await (
        webpEncFactory as unknown as (opts: Record<string, unknown>) => Promise<WebpEncoderModule>
      )({
        noInitialRun: true,
        instantiateWasm(
          imports: WebAssembly.Imports,
          callback: (instance: WebAssembly.Instance) => void,
        ) {
          const instance = new WebAssembly.Instance(compiled, imports);
          callback(instance);
          return instance.exports;
        },
      }));
    });
  }
  return webpReady;
}

export class RenderLimitError extends Error {}

export interface RenderOptions {
  format?: ImageFormat;
  scale?: number;
}

export interface RenderedImage {
  bytes: Uint8Array;
  contentType: string;
  format: ImageFormat;
  width: number;
  height: number;
}

/**
 * Render a `Workspace` into PNG, SVG, JPEG or WebP bytes in Node / serverless.
 *
 * Uses the exact same `computeLayout`, `buildOps` and `buildSvg` pipeline as
 * the browser app, and rasterizes through `resvg` with the bundled JetBrains
 * Mono Nerd Font faces.
 */
export async function renderWorkspace(
  workspace: Workspace,
  { format = "png", scale = EXPORT_SCALE }: RenderOptions = {},
): Promise<RenderedImage> {
  const theme = themeById(workspace.themeId);
  const layout = computeLayout(documentToRenderLines(workspace.document), theme, workspace.frame);
  const background = themedBackground(backgroundById(workspace.backgroundId), theme);
  const scene: Scene = { layout, frame: workspace.frame, theme, background };

  const opaqueBackdrop = format === "jpeg" && !background ? theme.background : undefined;
  const ops = buildOps(scene, opaqueBackdrop);
  const usage = fontUsageFor(textOps(ops), FONT_FACES);

  if (format === "svg") {
    const fontCss = await embeddedFontCssFromDisk(usage);
    const svg = buildSvg(scene, fontCss);
    return {
      bytes: new TextEncoder().encode(svg),
      contentType: FORMAT_CONTENT_TYPES.svg,
      format,
      width: Math.ceil(layout.width),
      height: Math.ceil(layout.height),
    };
  }

  const targetWidth = Math.ceil(layout.width * scale);
  const targetHeight = Math.ceil(layout.height * scale);
  if (targetWidth * targetHeight > API_LIMITS.maxOutputPixels) {
    throw new RenderLimitError(
      `Rendered image (${targetWidth}x${targetHeight}) exceeds the ${API_LIMITS.maxOutputPixels.toLocaleString("en-US")}-pixel limit. Reduce lines, columns or scale.`,
    );
  }

  // Only load the text faces actually needed, plus the icon face when PUA
  // glyphs appear — avoiding the 880 KB icon font on ordinary screenshots.
  const filesToLoad = usage.faces.map((face) => face.file);
  if (filesToLoad.length === 0) filesToLoad.push(FONT_FACES[0]!.file);
  if (usage.icons) filesToLoad.push(ICON_FONT_FILE);

  const rasterize = await getRasterizer();
  const svg = buildSvg(scene, "", opaqueBackdrop, scale);
  const rendered = await rasterize(svg, filesToLoad);

  if (format === "png") {
    return {
      bytes: rendered.asPng(),
      contentType: FORMAT_CONTENT_TYPES.png,
      format,
      width: rendered.width,
      height: rendered.height,
    };
  }

  if (format === "jpeg") {
    await ensureJpeg();
    const imageData = {
      data: new Uint8ClampedArray(rendered.pixels),
      width: rendered.width,
      height: rendered.height,
    } as ImageData;
    const buffer = await encodeJpeg(imageData, { quality: 95 });
    return {
      bytes: new Uint8Array(buffer),
      contentType: FORMAT_CONTENT_TYPES.jpeg,
      format,
      width: rendered.width,
      height: rendered.height,
    };
  }

  const webpMod = await ensureWebp();
  const encoded = webpMod.encode(rendered.pixels, rendered.width, rendered.height, {
    ...webpDefaultOptions,
    quality: 95,
  });
  if (!encoded) throw new Error("WebP encoding failed");
  return {
    bytes: new Uint8Array(encoded),
    contentType: FORMAT_CONTENT_TYPES.webp,
    format,
    width: rendered.width,
    height: rendered.height,
  };
}
