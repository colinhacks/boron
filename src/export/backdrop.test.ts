import { describe, expect, it } from "vitest";
import { oklch } from "culori";
import { THEMES, themeById } from "../core/themes.ts";
import { BACKGROUNDS, backgroundById, formatRainbowBackdropId, toSolidPresetId } from "./background.ts";
import { themedBackground } from "./backdrop.ts";

const nord = themeById("nord");
const vscode = themeById("vscode");
const orange = backgroundById("orange")!;

/** Total hue travelled along a multi-stop gradient, in degrees. */
function hueSpan(stops: readonly string[]): number {
  const hues = stops.map((stop) => oklch(stop)!.h ?? 0);
  return hues
    .slice(1)
    .reduce((sum, hue, index) => sum + Math.abs(((((hue - hues[index]!) % 360) + 540) % 360) - 180), 0);
}

const medianChroma = (stops: readonly string[]) =>
  [...stops.map((stop) => oklch(stop)!.c)].sort((a, b) => a - b)[Math.floor(stops.length / 2)]!;

const meanLightness = (stops: readonly string[]) =>
  stops.reduce((sum, stop) => sum + oklch(stop)!.l, 0) / stops.length;

describe("themedBackground", () => {
  it("keeps the backdrop's identity — only the stops move", () => {
    const themed = themedBackground(orange, nord)!;
    expect(themed.id).toBe("orange");
    expect(themed.name).toBe("Orange");
    expect(themed.angle).toBe(orange.angle);
    expect(themed.stops).toHaveLength(orange.stops.length);
    expect(themed.stops).not.toEqual(orange.stops);
  });

  it("leaves a transparent frame alone", () => {
    expect(themedBackground(null, nord)).toBeNull();
  });

  it("hands back picked flat fills and custom gradients untouched, on every theme", () => {
    const fill = backgroundById("#ff6600")!;
    const customGrad = backgroundById("#ff9526,#fde047,#ea580c@45")!;
    for (const theme of THEMES) {
      expect(themedBackground(fill, theme)).toEqual(fill);
      expect(themedBackground(customGrad, theme)).toEqual(customGrad);
    }
  });

  it("harmonizes solid:<preset> to the active theme while keeping a single stop", () => {
    const solidOrange = backgroundById(toSolidPresetId("orange"))!;
    const onNord = themedBackground(solidOrange, nord)!;
    const onVscode = themedBackground(solidOrange, vscode)!;
    expect(onNord.id).toBe("solid:orange");
    expect(onNord.stops).toHaveLength(1);
    expect(onVscode.stops).toHaveLength(1);
    expect(oklch(onNord.stops[0]!)!.c).toBeLessThan(oklch(onVscode.stops[0]!)!.c);
  });

  it("is pure in the backdrop and the theme", () => {
    expect(themedBackground(orange, nord)).toEqual(themedBackground(orange, nord));
  });

  it("runs a muted theme's backdrop less saturated than a vivid one's", () => {
    expect(medianChroma(themedBackground(orange, nord)!.stops)).toBeLessThan(
      medianChroma(themedBackground(orange, vscode)!.stops),
    );
  });

  it("separates Deep, Vivid, and Pastel cleanly by lightness across every rainbow hue and theme", () => {
    for (const theme of THEMES) {
      for (const spec of BACKGROUNDS.slice(0, 8)) {
        const deep = themedBackground(backgroundById(formatRainbowBackdropId(spec.id, "deep", 90, false)), theme)!;
        const vivid = themedBackground(backgroundById(formatRainbowBackdropId(spec.id, "vivid", 90, false)), theme)!;
        const pastel = themedBackground(backgroundById(formatRainbowBackdropId(spec.id, "pastel", 90, false)), theme)!;
        expect(meanLightness(deep.stops), `${spec.id} deep < vivid on ${theme.id}`).toBeLessThan(meanLightness(vivid.stops) - 0.1);
        expect(meanLightness(vivid.stops), `${spec.id} vivid < pastel on ${theme.id}`).toBeLessThan(meanLightness(pastel.stops) - 0.05);
      }
    }
  });

  it("tracks the requested hue spread from monochrome (0°) up to wide multi-stop arcs (150°)", () => {
    for (const theme of THEMES) {
      const mono = themedBackground(backgroundById("orange:0"), theme)!;
      const mid = themedBackground(backgroundById("orange"), theme)!;
      const wide = themedBackground(backgroundById("orange:pastel:150"), theme)!;

      expect(mono.stops).toHaveLength(2);
      expect(hueSpan(mono.stops), `0° on ${theme.id}`).toBeLessThan(4);

      expect(mid.stops).toHaveLength(3);
      expect(hueSpan(mid.stops), `90° on ${theme.id}`).toBeGreaterThan(80);
      expect(hueSpan(mid.stops), `90° on ${theme.id}`).toBeLessThan(100);

      expect(wide.stops).toHaveLength(5);
      expect(hueSpan(wide.stops), `150° on ${theme.id}`).toBeGreaterThan(135);
      expect(hueSpan(wide.stops), `150° on ${theme.id}`).toBeLessThan(165);
    }
  });

  it("keeps every rainbow column in strict monotonic hue order on every theme", () => {
    const rainbow = BACKGROUNDS.slice(0, 8);
    for (const theme of THEMES) {
      const hues = rainbow.map((background) => {
        const solid = themedBackground(backgroundById(toSolidPresetId(background.id)), theme)!;
        return oklch(solid.stops[0]!)!.h ?? 0;
      });
      for (let i = 1; i < hues.length; i++) {
        expect(hues[i]!, `${rainbow[i - 1]!.id} -> ${rainbow[i]!.id} on ${theme.id}`).toBeGreaterThan(hues[i - 1]! + 15);
      }
      expect(hues[0], `red on ${theme.id}`).toBeGreaterThanOrEqual(18);
      expect(hues[0], `red on ${theme.id}`).toBeLessThanOrEqual(35);
      expect(hues[1], `orange on ${theme.id}`).toBeGreaterThanOrEqual(41);
      expect(hues[1], `orange on ${theme.id}`).toBeLessThanOrEqual(61);
      expect(hues[2], `yellow on ${theme.id}`).toBeGreaterThanOrEqual(83);
      expect(hues[2], `yellow on ${theme.id}`).toBeLessThanOrEqual(107);
      expect(hues[3], `green on ${theme.id}`).toBeGreaterThanOrEqual(131);
      expect(hues[3], `green on ${theme.id}`).toBeLessThanOrEqual(157);
    }
  });

  it("keeps all six neutral presets neutral on every theme", () => {
    for (const id of ["snow", "cloud", "mist", "slate", "graphite", "ink"]) {
      const background = backgroundById(id)!;
      for (const theme of THEMES) {
        const themed = themedBackground(background, theme)!;
        for (const stop of themed.stops) {
          expect(oklch(stop)!.c, `${id} on ${theme.id}`).toBeLessThan(0.03);
        }
      }
    }
  });
});
