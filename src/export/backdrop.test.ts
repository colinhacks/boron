import { describe, expect, it } from "vitest";
import { oklch } from "culori";
import { THEMES, themeById } from "../core/themes.ts";
import { BACKGROUNDS, backgroundById, toSolidPresetId } from "./background.ts";
import { themedBackground } from "./backdrop.ts";

const nord = themeById("nord");
const vscode = themeById("vscode");
const orange = backgroundById("orange")!;

/** Total hue travelled along a gradient, in degrees. */
function hueSpan(stops: readonly string[]): number {
  const hues = stops.map((stop) => oklch(stop)!.h ?? 0);
  return hues
    .slice(1)
    .reduce((sum, hue, index) => sum + Math.abs(((((hue - hues[index]!) % 360) + 540) % 360) - 180), 0);
}

const medianChroma = (stops: readonly string[]) =>
  [...stops.map((stop) => oklch(stop)!.c)].sort((a, b) => a - b)[Math.floor(stops.length / 2)]!;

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

  /**
   * Presets (both gradient and `solid:<preset>`) are roles the theme
   * harmonizes; a fill or custom gradient somebody picked by hand is the answer
   * itself. Adapting it would paint different stops than the picker is showing.
   */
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

  /**
   * Every chromatic rainbow column sits inside a strict hue fence so harmonizing
   * to a theme never steals a colour's identity — orange never turns pink on
   * Dracula, yellow never turns lime on Boron, and green never turns olive on
   * Tokyo Night.
   */
  it("keeps every vivid rainbow column in strict monotonic hue order on every theme", () => {
    const vivid = BACKGROUNDS.slice(0, 8);
    for (const theme of THEMES) {
      const hues = vivid.map((background) => {
        const solid = themedBackground(backgroundById(toSolidPresetId(background.id)), theme)!;
        return oklch(solid.stops[0]!)!.h ?? 0;
      });
      for (let i = 1; i < hues.length; i++) {
        expect(hues[i]!, `${vivid[i - 1]!.id} -> ${vivid[i]!.id} on ${theme.id}`).toBeGreaterThan(hues[i - 1]! + 15);
      }
      // Red stays red, orange stays orange, yellow stays yellow, green stays green.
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

  it("keeps every chromatic gradient inside its clean tonal sweep", () => {
    for (const background of BACKGROUNDS.slice(0, 16)) {
      for (const theme of THEMES) {
        const sweep = hueSpan(themedBackground(background, theme)!.stops);
        expect(sweep, `${background.id} on ${theme.id}`).toBeGreaterThan(10);
        expect(sweep, `${background.id} on ${theme.id}`).toBeLessThan(26);
      }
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
