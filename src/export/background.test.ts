import { describe, expect, it } from "vitest";
import { converter, differenceEuclidean, modeOklab, modeOklch, modeRgb, useMode } from "culori/fn";
import { THEMES } from "../core/themes.ts";
import {
  BACKDROP_TONES,
  BACKGROUNDS,
  DEFAULT_BACKGROUND_ID,
  DEFAULT_GRADIENT_ANGLE,
  DEFAULT_HUE_SPREAD,
  DEFAULT_TONE,
  backgroundById,
  backgroundCss,
  companionStop,
  flatColor,
  formatCustomGradientId,
  formatRainbowBackdropId,
  isCustomBackgroundId,
  isCustomGradientId,
  isFillId,
  isSolidPresetId,
  midpointStop,
  normalizeCustomGradientId,
  normalizePresetBackdropId,
  parseCustomGradientId,
  parsePresetBackdropId,
  stopCountForSpread,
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
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) sum += distance(a[i]!, b[i]!);
  return sum / len;
}

const hue = (stop: string) => oklch(stop)!.h ?? 0;

describe("the backdrop set", () => {
  it("lists the single-row rainbow followed by six light-to-dark neutrals, defaulting to vivid purple at 90°", () => {
    expect(DEFAULT_BACKGROUND_ID).toBe("purple");
    expect(DEFAULT_TONE).toBe("vivid");
    expect(DEFAULT_HUE_SPREAD).toBe(90);
    expect(BACKDROP_TONES).toEqual(["pastel", "vivid", "deep"]);
    expect(BACKGROUNDS.map((background) => background.id)).toEqual([
      "red",
      "orange",
      "yellow",
      "green",
      "cyan",
      "blue",
      "purple",
      "pink",
      "snow",
      "cloud",
      "mist",
      "slate",
      "graphite",
      "ink",
    ]);
  });

  it("still resolves every retired v1 and deep-row preset id so existing share links survive", () => {
    for (const legacy of [
      "midnight",
      "ember",
      "mint",
      "dusk",
      "sand",
      "arctic",
      "crimson",
      "rust",
      "amber",
      "forest",
      "teal",
      "navy",
      "plum",
    ]) {
      const resolved = backgroundById(legacy);
      expect(resolved, legacy).not.toBeNull();
      expect(resolved!.id).toBe(legacy);
      expect(resolved!.stops.length).toBeGreaterThanOrEqual(2);
      expect(normalizePresetBackdropId(legacy)).toBe(legacy);
      expect(BACKGROUNDS.some((background) => background.id === legacy)).toBe(false);
    }
  });

  it("parses, formats, and canonicalizes rainbow tone and hue-spread modifiers", () => {
    expect(formatRainbowBackdropId("orange", "vivid", 90, false)).toBe("orange");
    expect(formatRainbowBackdropId("orange", "pastel", 90, false)).toBe("orange:pastel");
    expect(formatRainbowBackdropId("orange", "vivid", 45, false)).toBe("orange:45");
    expect(formatRainbowBackdropId("orange", "deep", 20, false)).toBe("orange:deep:20");
    expect(formatRainbowBackdropId("orange", "vivid", 90, true)).toBe("solid:orange");
    expect(formatRainbowBackdropId("orange", "pastel", 90, true)).toBe("solid:orange:pastel");

    // Redundant defaults collapse to one canonical spelling.
    expect(normalizePresetBackdropId("orange:vivid")).toBe("orange");
    expect(normalizePresetBackdropId("orange:vivid:90")).toBe("orange");
    expect(normalizePresetBackdropId("orange:90")).toBe("orange");
    expect(normalizePresetBackdropId("orange:pastel:90")).toBe("orange:pastel");
    expect(normalizePresetBackdropId("orange:vivid:45")).toBe("orange:45");
    expect(normalizePresetBackdropId("solid:orange:vivid")).toBe("solid:orange");

    const wide = parsePresetBackdropId("orange:pastel:150")!;
    expect(wide.kind).toBe("rainbow");
    if (wide.kind === "rainbow") {
      expect(wide.spec.id).toBe("orange");
      expect(wide.tone).toBe("pastel");
      expect(wide.spread).toBe(150);
      expect(wide.solid).toBe(false);
    }

    // Wide arcs emit multi-stop OKLCH ramps so RGB interpolation never cuts through grey.
    expect(stopCountForSpread(0)).toBe(2);
    expect(stopCountForSpread(40)).toBe(2);
    expect(stopCountForSpread(90)).toBe(3);
    expect(stopCountForSpread(120)).toBe(4);
    expect(stopCountForSpread(180)).toBe(5);
    expect(backgroundById("orange")!.stops).toHaveLength(3);
    expect(backgroundById("orange:pastel:150")!.stops).toHaveLength(5);

    for (const bad of [
      "orange:181",
      "orange:-10",
      "orange:neon",
      "snow:pastel",
      "solid:orange:90",
      "solid:orange:pastel:90",
      "midnight:pastel",
    ]) {
      expect(parsePresetBackdropId(bad), bad).toBeNull();
    }
  });

  it("resolves solid:<preset> as a single flat stop without adding it to the gradient list", () => {
    const solid = backgroundById(toSolidPresetId("orange"))!;
    expect(solid.id).toBe("solid:orange");
    expect(solid.stops).toHaveLength(1);
    expect(isSolidPresetId("solid:orange")).toBe(true);
    expect(isSolidPresetId("solid:orange:pastel")).toBe(true);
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
    expect(isFillId("purple")).toBe(false);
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
    expect(normalizeCustomGradientId("#F60,#09F@135")).toBe("#ff6600,#0099ff");
    expect(formatCustomGradientId(["#FF6600", "#0099FF"], 135)).toBe("#ff6600,#0099ff");
    expect(formatCustomGradientId(["#FF6600", "#0099FF"], 90)).toBe("#ff6600,#0099ff@90");
    expect(isCustomGradientId("#ff9526,#ea580c")).toBe(true);
    expect(isCustomBackgroundId("#ff9526,#ea580c@45")).toBe(true);

    const parsed = backgroundById("#ff9526,#fde047,#ea580c@45")!;
    expect(parsed.angle).toBe(45);
    expect(parsed.stops).toEqual(["#ff9526", "#fde047", "#ea580c"]);
    expect(backgroundCss(parsed)).toBe("linear-gradient(45deg, #ff9526, #fde047, #ea580c)");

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

  it("writes a flat fill as a plain colour rather than as a gradient", () => {
    expect(backgroundCss(backgroundById("#ff6600"))).toBe("#ff6600");
    expect(flatColor(backgroundById("#ff6600")!)).toBe("#ff6600");
    expect(backgroundCss(backgroundById("purple"))).toContain("linear-gradient(");
    expect(flatColor(backgroundById("purple")!)).toBeNull();
    expect(backgroundCss(null)).toBe("transparent");
  });

  it("orders the rainbow row monotonically around the hue wheel", () => {
    const rainbow = BACKGROUNDS.slice(0, 8);
    const hues = rainbow.map((background) => hue(backgroundById(toSolidPresetId(background.id))!.stops[0]!));
    for (let i = 1; i < hues.length; i++) {
      expect(hues[i]!, `${rainbow[i - 1]!.id} -> ${rainbow[i]!.id}`).toBeGreaterThan(hues[i - 1]! + 15);
    }
  });

  it("covers true red, orange, yellow, and green in the rainbow row", () => {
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
          ).toBeGreaterThan(0.06);
        }
      }
    }
  });
});
