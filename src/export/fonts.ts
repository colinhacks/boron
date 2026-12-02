import iconsUrl from "../assets/fonts/boron-icons.woff2?url";
import italicUrl from "../assets/fonts/boron-mono-400-italic.woff2?url";
import regularUrl from "../assets/fonts/boron-mono-400-normal.woff2?url";
import boldItalicUrl from "../assets/fonts/boron-mono-700-italic.woff2?url";
import boldUrl from "../assets/fonts/boron-mono-700-normal.woff2?url";
import {
  FONT_FACES,
  FONT_FAMILY,
  FONT_NAME,
  ICON_FONT_NAME,
  ICON_WEIGHT_RANGE,
  fontFaceRule,
  fontUsageFor,
  hasIconGlyphs,
  type FontFaceSpec,
  type FontUsage as BaseFontUsage,
  type TextRun,
} from "./font-meta.ts";

export { FONT_FAMILY, FONT_NAME, ICON_FONT_NAME, hasIconGlyphs, type TextRun };

interface Face extends FontFaceSpec {
  url: string;
}

const FACE_URLS: Record<string, string> = {
  "boron-mono-400-normal.woff2": regularUrl,
  "boron-mono-400-italic.woff2": italicUrl,
  "boron-mono-700-normal.woff2": boldUrl,
  "boron-mono-700-italic.woff2": boldItalicUrl,
};

const FACES: readonly Face[] = FONT_FACES.map((face) => ({ ...face, url: FACE_URLS[face.file]! }));

/** Which faces a particular document actually needs. */
export type FontUsage = BaseFontUsage<Face>;

export function fontUsage(runs: Iterable<TextRun>): FontUsage {
  return fontUsageFor(runs, FACES);
}

const loading = new Map<string, Promise<void>>();

function loadFace(family: string, url: string, descriptors: FontFaceDescriptors): Promise<void> {
  const key = `${family} ${url}`;
  let pending = loading.get(key);
  if (!pending) {
    pending = new FontFace(family, `url(${url}) format("woff2")`, descriptors).load().then((face) => {
      document.fonts.add(face);
    });
    loading.set(key, pending);
  }
  return pending;
}

/**
 * Register the faces we render with. Declaring them from JS rather than a
 * stylesheet keeps the display font and the font embedded into exported SVG
 * byte-identical — there is only one set of files.
 *
 * The icon face is opt-in because it is 880 KB against 203 KB for all four text
 * faces, and most terminal screenshots contain no icon at all. Callers that are
 * about to rasterize have to await this: unlike the browser's own lazy fetch, a
 * canvas `fillText` will not come back and repaint once the font lands.
 */
export function ensureFontsLoaded({ icons = false }: { icons?: boolean } = {}): Promise<void> {
  const pending = FACES.map((face) => loadFace(FONT_NAME, face.url, { weight: face.weight, style: face.style }));
  if (icons) pending.push(loadFace(ICON_FONT_NAME, iconsUrl, { weight: ICON_WEIGHT_RANGE }));
  return Promise.all(pending).then(() => undefined);
}

const dataUrls = new Map<string, Promise<string>>();

function toDataUrl(url: string): Promise<string> {
  let pending = dataUrls.get(url);
  if (!pending) {
    pending = (async () => {
      const response = await fetch(url);
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
      }
      return `data:font/woff2;base64,${btoa(binary)}`;
    })();
    dataUrls.set(url, pending);
  }
  return pending;
}

/** `@font-face` rules with the fonts inlined, for a self-contained SVG. */
export async function embeddedFontCss(usage: FontUsage): Promise<string> {
  const rules = await Promise.all(
    usage.faces.map(async (face) => fontFaceRule(FONT_NAME, await toDataUrl(face.url), face.style, face.weight)),
  );
  if (usage.icons) {
    // One rule for every weight: the patcher inserts the same outlines into all
    // four source faces, so a second copy would have nothing different to say.
    // Claiming the whole weight range is what stops a bold run from getting a
    // synthetic-bold icon. An italic run can still be given a synthetic oblique
    // — CSS has no way to declare one face upright *and* italic — but a slanted
    // icon inside an italic span is a good deal for 660 KB.
    rules.push(fontFaceRule(ICON_FONT_NAME, await toDataUrl(iconsUrl), "normal", ICON_WEIGHT_RANGE));
  }
  return rules.join("\n");
}
