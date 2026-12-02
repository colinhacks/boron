import { describe, expect, it } from "vitest";
import { parseAnsi } from "../core/ansi.ts";
import { documentToRenderLines, parsedLinesToDocument } from "../core/document.ts";
import { themeById } from "../core/themes.ts";
import { ASPECT_PRESETS, DEFAULT_FRAME, aspectById, computeLayout, fitToCanvas } from "./layout.ts";

const OG = aspectById("og")!;

// 7.5% of the 630px short side. Spelled out rather than recomputed from the
// ratio, so a change to the constant fails here instead of quietly agreeing.
const MARGIN = 47.25;

describe("aspectById", () => {
  it("resolves the presets by id", () => {
    expect(aspectById("og")).toEqual({ id: "og", label: "1.91:1", width: 1200, height: 630 });
    expect(aspectById("square")?.width).toBe(1080);
    expect(aspectById("wide")?.height).toBe(1080);
  });

  it("reads an unknown id as no aspect at all", () => {
    // Falling back to a *different* preset would crop the picture to a canvas
    // nobody asked for; free-sized is the only safe default.
    expect(aspectById("instagram-story")).toBeNull();
    expect(aspectById(null)).toBeNull();
  });

  it("only offers canvases whose sizes are the ones the specs name", () => {
    expect(ASPECT_PRESETS.map((preset) => `${preset.width}x${preset.height}`)).toEqual([
      "1200x630",
      "1080x1080",
      "1920x1080",
    ]);
  });
});

describe("fitToCanvas", () => {
  it("fills the width when the block is the wider one, and centres the rest", () => {
    const fit = fitToCanvas(2211, 200, OG);
    expect(fit.scale).toBeCloseTo(0.5, 10);
    expect(fit.x).toBeCloseTo(MARGIN, 10);
    expect(fit.y).toBeCloseTo((630 - 100) / 2, 10);
  });

  it("fills the height when the block is the taller one", () => {
    const fit = fitToCanvas(200, 1071, OG);
    expect(fit.scale).toBeCloseTo(535.5 / 1071, 10);
    expect(fit.y).toBeCloseTo(MARGIN, 10);
    expect(fit.x).toBeCloseTo((1200 - 100) / 2, 10);
  });

  it("enlarges a block smaller than the canvas rather than floating it in the middle", () => {
    // The deliberate part: a six-line paste on an Open Graph card would
    // otherwise sit at a tenth of the width in a lake of gradient.
    const fit = fitToCanvas(100, 50, OG);
    expect(fit.scale).toBeGreaterThan(1);
    expect(fit.scale).toBeCloseTo(535.5 / 50, 10);
  });

  it("shrinks a block bigger than the canvas, which is what costs the fixed 15px", () => {
    const fit = fitToCanvas(4000, 3000, OG);
    expect(fit.scale).toBeLessThan(1);
    expect(3000 * fit.scale).toBeCloseTo(535.5, 10);
  });

  it("never lets the block touch an edge, whatever shape it is", () => {
    for (const preset of ASPECT_PRESETS) {
      for (const [width, height] of [
        [10, 10],
        [4000, 20],
        [20, 4000],
        [1200, 630],
      ]) {
        const fit = fitToCanvas(width!, height!, preset);
        const margin = Math.min(preset.width, preset.height) * 0.075;
        expect(fit.x).toBeGreaterThanOrEqual(margin - 1e-9);
        expect(fit.y).toBeGreaterThanOrEqual(margin - 1e-9);
        // Centred, so the far edge clears by exactly as much as the near one.
        expect(fit.x + width! * fit.scale).toBeCloseTo(preset.width - fit.x, 9);
        expect(fit.y + height! * fit.scale).toBeCloseTo(preset.height - fit.y, 9);
      }
    }
  });
});

describe("computeLayout", () => {
  const theme = themeById("boron");

  it("computes exact grid geometry without a browser canvas", () => {
    const lines = documentToRenderLines(parsedLinesToDocument(parseAnsi("$ npm test\n\x1b[32m✓\x1b[0m passed")));
    const layout = computeLayout(lines, theme, DEFAULT_FRAME);

    expect(layout.fontSize).toBe(15);
    expect(layout.lineHeight).toBe(23);
    expect(layout.charWidth).toBe(9);
    expect(layout.halfLeading).toBe(1.5);
    expect(layout.wrapWidth).toBe(80 * 9);
    expect(layout.lines).toHaveLength(2);
    // Line 0 splits "$ " (2 chars = 18px) and "npm test" (8 chars = 72px)
    expect(layout.lines[0]!.spans.map((s) => [s.text, s.x, s.width])).toEqual([
      ["$ ", 24, 18],
      ["npm test", 42, 72],
    ]);
    // Baseline sits at top + halfLeading (1.5) + ascent (15) = top + 16.5
    expect(layout.lines[0]!.baseline - layout.lines[0]!.top).toBe(16.5);
  });

  it("widens the terminal block to fit wide CJK or emoji rows without clipping", () => {
    const lines = documentToRenderLines(parsedLinesToDocument(parseAnsi("🚀".repeat(12))));
    const layout = computeLayout(lines, theme, { ...DEFAULT_FRAME, columns: 10 });
    // First wrapped row holds 10 emoji = 20 cells = 180px > wrapWidth (90px)
    expect(layout.widest).toBe(180);
    expect(layout.terminal.width).toBe(180 + 48);
  });

  it("scales all measurements onto a fixed aspect canvas", () => {
    const lines = documentToRenderLines(parsedLinesToDocument(parseAnsi("$ echo hi\nhi")));
    const layout = computeLayout(lines, theme, { ...DEFAULT_FRAME, aspect: "og" });
    expect(layout.width).toBe(1200);
    expect(layout.height).toBe(630);
    expect(layout.contentScale).toBeGreaterThan(1);
    expect(layout.fontSize).toBeCloseTo(15 * layout.contentScale, 9);
  });
});
