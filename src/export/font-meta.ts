/**
 * Pure font metadata shared between the browser app, standalone SVG export,
 * and server-side rasterization.
 *
 * Kept separate from `fonts.ts` because `fonts.ts` imports `.woff2?url` assets
 * through Vite and touches `FontFace` / `fetch`, neither of which exists in a
 * plain Node or serverless runtime.
 */

export const FONT_NAME = "Boron Mono";
export const ICON_FONT_NAME = "Boron Icons";

/**
 * The family name recorded inside the bundled Nerd-Font-patched JetBrains Mono
 * `.woff2` files' `name` tables.
 *
 * Browsers match `@font-face` declarations by `FONT_NAME` / `ICON_FONT_NAME`
 * first; SVG rasterizers like `resvg` ignore `@font-face` data URLs and look up
 * loaded `fontBuffers` by their internal `name` table instead. Listing this
 * name after the two `@font-face` aliases lets the exact same SVG and `.woff2`
 * files render identically in both.
 */
export const BUNDLED_FONT_INTERNAL_NAME = "JetBrainsMono NFM";

/**
 * The icon family sits *after* the text family, and that ordering is the whole
 * mechanism. A browser resolves the stack per character, not per run: every
 * character the text faces cover is drawn from them, and only the ones they do
 * not fall through to the icons. So one icon face serves every weight and style
 * without a `unicode-range` to keep in step with the subsetter.
 */
export const FONT_FAMILY = `"${FONT_NAME}", "${ICON_FONT_NAME}", ui-monospace, SFMono-Regular, Menlo, monospace`;

/**
 * The Private Use Area, where Nerd Fonts puts the ~10,500 glyphs it patches in.
 * Keep in step with `PUA_RANGES` in scripts/build-fonts.py: that file subsets on
 * these boundaries and this one decides whether the resulting face is worth
 * fetching, so a disagreement shows up as a tofu box rather than as an error.
 *
 * Testing the PUA rather than "U+E000 and above" is deliberate. The patched font
 * maps about fifty non-icon glyphs above U+E000 — ℂ ℍ ℕ, some fullwidth forms,
 * and U+FFFD, the replacement character you get for undecodable bytes — and all
 * of them are in the text faces. Treating those as icons would make a single ``
 * in a paste pull down a megabyte.
 */
export const ICON_RANGES: readonly (readonly [number, number])[] = [
  [0xe000, 0xf8ff],
  [0xf0000, 0xffffd],
  [0x100000, 0x10fffd],
];

/**
 * The icon face is declared across the whole weight range rather than at 400, so
 * a bold run matches it exactly instead of being handed a synthetic bold.
 */
export const ICON_WEIGHT_RANGE = "100 900";

export interface FontFaceSpec {
  file: string;
  weight: "400" | "700";
  style: "normal" | "italic";
}

export const ICON_FONT_FILE = "boron-icons.woff2";

export const FONT_FACES: readonly FontFaceSpec[] = [
  { file: "boron-mono-400-normal.woff2", weight: "400", style: "normal" },
  { file: "boron-mono-400-italic.woff2", weight: "400", style: "italic" },
  { file: "boron-mono-700-normal.woff2", weight: "700", style: "normal" },
  { file: "boron-mono-700-italic.woff2", weight: "700", style: "italic" },
];

/** A run of text as an exporter will draw it — enough to pick the face for it. */
export interface TextRun {
  text: string;
  bold: boolean;
  italic: boolean;
}

/** Which faces a particular document actually needs. */
export interface FontUsage<F extends FontFaceSpec = FontFaceSpec> {
  /** The text faces it paints with, in a stable order. */
  faces: readonly F[];
  /** Whether anything it draws needs a glyph from the icon face. */
  icons: boolean;
}

/** Whether `text` contains a codepoint only the icon face covers. */
export function hasIconGlyphs(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0)!;
    if (ICON_RANGES.some(([low, high]) => code >= low && code <= high)) return true;
  }
  return false;
}

/**
 * What `runs` need, so an export can leave the rest out.
 *
 * Worth doing because the font dominates a self-contained SVG: before any of
 * this the four latin faces were 116 KB of base64 around a 3 KB picture. Most
 * documents have no italic in them at all, so the common export now inlines two
 * faces rather than four and comes out smaller than it did.
 */
export function fontUsageFor<F extends FontFaceSpec>(
  runs: Iterable<TextRun>,
  faces: readonly F[],
): FontUsage<F> {
  const used = new Set<F>();
  let icons = false;
  for (const run of runs) {
    if (run.text.length === 0) continue;
    const weight = run.bold ? "700" : "400";
    const style = run.italic ? "italic" : "normal";
    const face = faces.find((candidate) => candidate.weight === weight && candidate.style === style);
    if (face) used.add(face);
    icons ||= hasIconGlyphs(run.text);
  }
  // Filtered rather than taken from the set so the order is the declaration
  // order and not whatever order the document happened to use its styles in —
  // the same document has to export byte-for-byte the same file every time.
  return { faces: faces.filter((face) => used.has(face)), icons };
}

export function fontFaceRule(family: string, dataUrl: string, style: string, weight: string): string {
  return [
    "@font-face {",
    `  font-family: "${family}";`,
    `  font-style: ${style};`,
    `  font-weight: ${weight};`,
    `  src: url("${dataUrl}") format("woff2");`,
    "}",
  ].join("\n");
}
