/**
 * Terminal display width in cells, without asking a browser to measure text.
 *
 * Every mapped glyph in the bundled JetBrains Mono Nerd Font (all 12,121 of
 * them — ASCII, Latin, Greek, Cyrillic, box drawing, arrows, dingbats, braille,
 * math, and all Private Use Area icons) advances exactly `0.600 em` (one cell).
 * The only characters that occupy two cells are East Asian Wide / Fullwidth
 * glyphs and emoji rendered at emoji presentation; combining marks and control
 * characters take zero.
 */

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

const EMOJI_PRESENTATION = /\p{Emoji_Presentation}/u;
const ZERO_WIDTH_CLUSTER = /^[\p{Control}\p{Mark}\p{Format}]+$/u;
const REGIONAL_INDICATOR = /^[\u{1F1E6}-\u{1F1FF}]/u;

/**
 * East Asian Wide and Fullwidth Unicode blocks (Unicode 15/16 EastAsianWidth W/F).
 * Kept as a compact range check rather than a dependency so `core/` stays
 * zero-dependency and runs identically in browsers and serverless functions.
 */
function isEastAsianWide(code: number): boolean {
  return (
    code >= 0x1100 &&
    (code <= 0x115f || // Hangul Jamo init. consonants
      code === 0x2329 ||
      code === 0x232a ||
      (code >= 0x2e80 && code <= 0x303e && code !== 0x303f) || // CJK Radicals .. CJK Symbols
      (code >= 0x3040 && code <= 0x33ff) || // Hiragana, Katakana, Bopomofo, Hangul Compat, CJK Compat
      (code >= 0x3400 && code <= 0x4dbf) || // CJK Unified Ideographs Extension A
      (code >= 0x4e00 && code <= 0xa4cf) || // CJK Unified Ideographs, Yi
      (code >= 0xa960 && code <= 0xa97c) || // Hangul Jamo Extended-A
      (code >= 0xac00 && code <= 0xd7a3) || // Hangul Syllables
      (code >= 0xf900 && code <= 0xfaff) || // CJK Compatibility Ideographs
      (code >= 0xfe10 && code <= 0xfe19) || // Vertical Forms
      (code >= 0xfe30 && code <= 0xfe6b) || // CJK Compatibility Forms, Small Form Variants
      (code >= 0xff01 && code <= 0xff60) || // Fullwidth Forms
      (code >= 0xffe0 && code <= 0xffe6) || // Fullwidth Currency / Symbols
      (code >= 0x1aff0 && code <= 0x1b2ff) || // Kana Extended / Supplement / Nushu
      (code >= 0x1f200 && code <= 0x1f2ff) || // Enclosed Ideographic Supplement
      (code >= 0x20000 && code <= 0x3fffd)) // CJK Extensions B..I
  );
}

/** Whether `code` falls in a Private Use Area where Nerd Fonts puts single-cell icons. */
function isPrivateUse(code: number): boolean {
  return (
    (code >= 0xe000 && code <= 0xf8ff) ||
    (code >= 0xf0000 && code <= 0xffffd) ||
    (code >= 0x100000 && code <= 0x10fffd)
  );
}

/** Width in terminal cells of one grapheme cluster (0, 1 or 2). */
function graphemeWidth(cluster: string): number {
  const first = cluster.codePointAt(0);
  if (first === undefined) return 0;

  // Fast path: printable ASCII with no combining marks attached.
  if (cluster.length === 1 && first >= 0x20 && first <= 0x7e) return 1;

  if (ZERO_WIDTH_CLUSTER.test(cluster)) return 0;

  // Nerd Font icons live in the PUA and all advance exactly 1 cell (0.600 em).
  if (isPrivateUse(first)) return 1;

  // Explicit variation selectors override default presentation.
  if (cluster.includes("\uFE0E")) return 1;
  if (cluster.includes("\uFE0F") || cluster.includes("\u20E3")) return 2;

  if (REGIONAL_INDICATOR.test(cluster) || EMOJI_PRESENTATION.test(cluster)) return 2;

  return isEastAsianWide(first) ? 2 : 1;
}

/** Total terminal cell width of `text` (one cell = `0.6 × fontSize`). */
export function displayWidth(text: string): number {
  if (text.length === 0) return 0;

  // Pure printable ASCII needs no grapheme segmentation — the hot path for
  // almost every terminal span.
  let ascii = true;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) {
      ascii = false;
      break;
    }
  }
  if (ascii) return text.length;

  let width = 0;
  for (const { segment } of segmenter.segment(text)) {
    width += graphemeWidth(segment);
  }
  return width;
}
