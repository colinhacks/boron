import { describe, expect, it } from "vitest";
import { converter, differenceEuclidean, modeOklab, modeOklch, modeRgb, useMode } from "culori/fn";
import { THEMES } from "../core/themes.ts";
import {
  BACKGROUNDS,
  DEFAULT_GRADIENT_ANGLE,
  backgroundById,
  backgroundCss,
  companionStop,
  flatColor,
  formatCustomGradientId,
  isCustomBackgroundId,
  isCustomGradientId,
  isFillId,
  isSolidPresetId,
  midpointStop,
  normalizeCustomGradientId,
  parseCustomGradientId,
  toSolidPresetId,
} from "./background.ts";
import { themedBackground } from "./backdrop.ts";

useMode(modeRgb);
useMode(modeOklch);
useMode(modeOklab);
const oklch = converter("oklch");
const distance = differenceEuclidean("oklab");

/** Mean perceptual distance between two gradients, stop for stop. */
function gap(a: readonly string[], b: readonly string[]): number {
  return a.reduce((sum, stop, index) => sum + distance(stop, b[index]!), 0) / a.length;
}

const hue = (stop: string) => oklch(stop)!.h ?? 0;

describe("the backdrop set", () => {
  it("lists the two-row rainbow followed by six light-to-dark neutrals", () => {
    expect(BACKGROUNDS.map((background) => background.id)).toEqual([
      "red",
      "orange",
      "yellow",
      "green",
      "cyan",
      "blue",
      "purple",
      "pink",
      "crimson",
      "rust",
      "amber",
      "forest",
      "teal",
      "navy",
      "midnight",
      "plum",
      "snow",
      "cloud",
      "mist",
      "slate",
      "graphite",
      "ink",
    ]);
  });

  it("still resolves every retired v1 preset id so existing share links survive", () => {
    for (const legacy of ["ember", "mint", "dusk", "sand", "arctic"]) {
      const resolved = backgroundById(legacy);
      expect(resolved, legacy).not.toBeNull();
      expect(resolved!.id).toBe(legacy);
      expect(resolved!.stops).toHaveLength(2);
      // Retired ids resolve, but do not clutter the new 8 × 3 rainbow picker.
      expect(BACKGROUNDS.some((background) => background.id === legacy)).toBe(false);
    }
  });

  it("resolves solid:<preset> as a single flat stop without adding it to the gradient list", () => {
    const solid = backgroundById(toSolidPresetId("orange"))!;
    expect(solid.id).toBe("solid:orange");
    expect(solid.stops).toHaveLength(1);
    expect(isSolidPresetId("solid:orange")).toBe(true);
    expect(isSolidPresetId("solid:mint")).toBe(true);
    expect(isSolidPresetId("solid:not-a-preset")).toBe(false);
    expect(flatColor(solid)).toBe(solid.stops[0]);
    expect(backgroundCss(solid)).toBe(solid.stops[0]);
  });

  it("reads a hex colour as a flat backdrop of its own, without adding one to the set", () => {
    const fill = backgroundById("#ff6600")!;
    expect(fill.stops).toEqual(["#ff6600"]);
    expect(BACKGROUNDS.some((background) => background.id === fill.id)).toBe(false);
    expect(isFillId("#ff6600")).toBe(true);
    expect(isFillId("midnight")).toBe(false);
    expect(isFillId("none")).toBe(false);
    expect(isCustomBackgroundId("#ff6600")).toBe(true);
  });

  it("parses, formats, and canonicalizes custom linear gradients with optional angles", () => {
    expect(parseCustomGradientId("#ff9526,#ea580c")).toEqual({
      stops: ["#ff9526", "#ea580c"],
      angle: DEFAULT_GRADIENT_ANGLE,
    });
    expect(parseCustomGradientId("#F60,#09F@90")).toEqual({
      stops: ["#ff6600", "#0099ff"],
      angle: 90,
    });
    expect(parseCustomGradientId("#ff9526,#fde047,#ea580c@45")).toEqual({
      stops: ["#ff9526", "#fde047", "#ea580c"],
      angle: 45,
    });
    // Default angle 135° is omitted in canonical form.
    expect(normalizeCustomGradientId("#F60,#09F@135")).toBe("#ff6600,#0099ff");
    expect(formatCustomGradientId(["#FF6600", "#0099FF"], 135)).toBe("#ff6600,#0099ff");
    expect(formatCustomGradientId(["#FF6600", "#0099FF"], 90)).toBe("#ff6600,#0099ff@90");
    expect(isCustomGradientId("#ff9526,#ea580c")).toBe(true);
    expect(isCustomBackgroundId("#ff9526,#ea580c@45")).toBe(true);

    const parsed = backgroundById("#ff9526,#fde047,#ea580c@45")!;
    expect(parsed.angle).toBe(45);
    expect(parsed.stops).toEqual(["#ff9526", "#fde047", "#ea580c"]);
    expect(backgroundCss(parsed)).toBe("linear-gradient(45deg, #ff9526, #fde047, #ea580c)");

    // Malformed strings are rejected rather than passed to CSS.
    for (const bad of [
      "#ff6600",
      "#ff6600,red",
      "#ff6600,#000000@360",
      "#ff6600,#000000@-10",
      "#ff6600,#000000@abc",
      "#ff6600,#000000@90@45",
      "#111,#222,#333,#444,#555,#666",
    ]) {
      expect(parseCustomGradientId(bad), bad).toBeNull();
    }
  });

  /**
   * A one-stop `linear-gradient()` is not a CSS gradient — the browser drops the
   * whole declaration rather than the surplus, so the preview would lose its
   * backdrop while both exporters kept theirs. Three renderers have to agree.
   */
  it("writes a flat fill as a plain colour rather than as a gradient", () => {
    expect(backgroundCss(backgroundById("#ff6600"))).toBe("#ff6600");
    expect(flatColor(backgroundById("#ff6600")!)).toBe("#ff6600");
    expect(backgroundCss(backgroundById("midnight"))).toContain("linear-gradient(");
    expect(flatColor(backgroundById("midnight")!)).toBeNull();
    expect(backgroundCss(null)).toBe("transparent");
  });

  it("orders both rainbow rows monotonically around the hue wheel", () => {
    for (const row of [BACKGROUNDS.slice(0, 8), BACKGROUNDS.slice(8, 16)]) {
      const hues = row.map((background) => hue(backgroundById(toSolidPresetId(background.id))!.stops[0]!));
      for (let i = 1; i < hues.length; i++) {
        expect(hues[i]!, `${row[i - 1]!.id} -> ${row[i]!.id}`).toBeGreaterThan(hues[i - 1]! + 15);
      }
    }
  });

  it("covers true red, orange, yellow, and green in the vivid row", () => {
    const midHue = (id: string) => hue(backgroundById(toSolidPresetId(id))!.stops[0]!);
    expect(midHue("red")).toBeGreaterThanOrEqual(20);
    expect(midHue("red")).toBeLessThanOrEqual(34);
    expect(midHue("orange")).toBeGreaterThanOrEqual(42);
    expect(midHue("orange")).toBeLessThanOrEqual(60);
    expect(midHue("yellow")).toBeGreaterThanOrEqual(84);
    expect(midHue("yellow")).toBeLessThanOrEqual(106);
    expect(midHue("green")).toBeGreaterThanOrEqual(132);
    expect(midHue("green")).toBeLessThanOrEqual(156);
  });

  it("derives valid hex companion and midpoint stops for custom gradient editing", () => {
    expect(isFillId(companionStop("#ff6600"))).toBe(true);
    expect(companionStop("#ff6600")).not.toBe("#ff6600");
    expect(isFillId(companionStop("#050505"))).toBe(true);
    expect(companionStop("#050505")).not.toBe("#050505");

    const mid = midpointStop("#ff9526", "#ea580c");
    expect(isFillId(mid)).toBe(true);
    expect(mid).not.toBe("#ff9526");
    expect(mid).not.toBe("#ea580c");
  });

  it("renders every preset distinctly on every theme", () => {
    for (const theme of THEMES) {
      const rendered = BACKGROUNDS.map((background) => ({
        id: background.id,
        stops: themedBackground(background, theme)!.stops,
      }));
      for (let i = 0; i < rendered.length; i++) {
        for (let j = i + 1; j < rendered.length; j++) {
          expect(
            gap(rendered[i]!.stops, rendered[j]!.stops),
            `${rendered[i]!.id} and ${rendered[j]!.id} on ${theme.id}`,
          ).toBeGreaterThan(0.05);
        }
      }
    }
  });
});
