import { clampChroma, converter, formatHex, modeOklch, modeRgb, useMode } from "culori/fn";
import { THEMES, type Theme } from "../core/themes.ts";
import {
  buildRainbowStops,
  isCustomBackgroundId,
  parsePresetBackdropId,
  type Background,
  type BackdropTone,
  type NeutralBackdropSpec,
  type RainbowHueSpec,
} from "./background.ts";

// Imported from `culori/fn` rather than `culori`, which registers every colour
// space the library ships and costs more in the bundle than this whole file.
// Registering means only sRGB, to read the hex in, and OKLCH to work in.
useMode(modeRgb);
useMode(modeOklch);
const oklch = converter("oklch");

/**
 * Theme-native rainbow harmonization.
 *
 * Every rainbow preset carries a hue (`red`..`pink`), a tone (`pastel`, `vivid`
 * or `deep`), and a hue spread (`0°–180°`, default `90°`). Harmonizing against
 * the active theme keeps full rainbow coverage and consistent theme character
 * together:
 *
 * - Each rainbow hue pulls smoothly toward any nearby ANSI accent on the theme
 *   (within `PULL_WINDOW`), clamped inside its non-overlapping `[hueMin, hueMax]`
 *   fence so no colour steals a neighbour's identity.
 * - Saturation scales toward the theme's median accent chroma (`CHROMA_BLEND`),
 *   so Nord's rainbow feels muted and arctic while VS Code and Dracula stay
 *   vivid (with a gentler blend in `pastel` so pastels stay soft rather than grey).
 * - Multi-stop OKLCH arc interpolation (`buildRainbowStops`) samples every stop
 *   at its own hue's natural luminance curve so wide arcs (60°–180°) never wash
 *   through grey mud or muddy olive.
 * - Neutrals adopt a whisper of the theme's background hue and chroma.
 *
 * Custom fills (`#rrggbb`) and custom gradients (`#a,#b[@deg]`) are never
 * modified: a colour the user explicitly picked is the answer, not a role.
 */

const CHROMATIC_SLOTS = [1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14];

const PULL_WINDOW = 28;
const PULL_STRENGTH = 0.78;
const CHROMA_BLEND = 0.8;
const PASTEL_CHROMA_BLEND = 0.55;
const ACCENT_LIGHTNESS_TRACKING = 0.2;
const BACKGROUND_LIGHTNESS_TRACKING = 0.18;
const NEUTRAL_TINT = 0.9;

function hueDelta(a: number, b: number): number {
  return ((((b - a) % 360) + 540) % 360) - 180;
}

function wrapHue(hue: number): number {
  return ((hue % 360) + 360) % 360;
}

function median(values: readonly number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
}

interface Character {
  accentChroma: number;
  accentLightness: number;
  hues: number[];
  backgroundLightness: number;
  backgroundChroma: number;
  backgroundHue: number;
}

function characterize(theme: Theme): Character {
  const bg = oklch(theme.background);
  const accents = CHROMATIC_SLOTS.map((slot) => oklch(theme.ansi[slot]!)).filter(
    (color): color is NonNullable<typeof color> => color !== undefined && color.c > 0.03 && color.h !== undefined,
  );
  return {
    accentChroma: accents.length ? median(accents.map((accent) => accent.c)) : 0,
    accentLightness: accents.length ? median(accents.map((accent) => accent.l)) : 0.75,
    hues: accents.map((accent) => accent.h!),
    backgroundLightness: bg?.l ?? 0.24,
    backgroundChroma: bg?.c ?? 0,
    backgroundHue: bg?.h ?? 264,
  };
}

const characters = new Map<string, Character>();

function characterOf(theme: Theme): Character {
  let character = characters.get(theme.id);
  if (!character) {
    character = characterize(theme);
    characters.set(theme.id, character);
  }
  return character;
}

const REFERENCE = {
  accentChroma: median(THEMES.map((theme) => characterOf(theme).accentChroma)),
  accentLightness: median(THEMES.map((theme) => characterOf(theme).accentLightness)),
  backgroundLightness: median(THEMES.map((theme) => characterOf(theme).backgroundLightness)),
};

function pullHueFenced(spec: RainbowHueSpec, themeHues: readonly number[]): number {
  let best = 0;
  let bestDist = Infinity;
  for (const hue of themeHues) {
    const delta = hueDelta(spec.hue, hue);
    const abs = Math.abs(delta);
    if (abs < bestDist) {
      bestDist = abs;
      best = delta;
    }
  }
  if (bestDist >= PULL_WINDOW) return spec.hue;
  const weight = Math.cos((bestDist / PULL_WINDOW) * (Math.PI / 2));
  const pulled = spec.hue + best * PULL_STRENGTH * weight;
  return Math.max(spec.hueMin, Math.min(spec.hueMax, pulled));
}

const toHex = (l: number, c: number, h: number) =>
  formatHex(clampChroma({ mode: "oklch", l, c, h: wrapHue(h) }, "oklch"));

function adaptRainbow(
  spec: RainbowHueSpec,
  tone: BackdropTone,
  spread: number,
  solid: boolean,
  character: Character,
): string[] {
  const centerH = pullHueFenced(spec, character.hues);
  const ratio = REFERENCE.accentChroma > 0 ? character.accentChroma / REFERENCE.accentChroma : 1;
  const blend = tone === "pastel" ? PASTEL_CHROMA_BLEND : CHROMA_BLEND;
  const chromaScale = Math.max(0.48, Math.min(1.16, 1 + (ratio - 1) * blend));
  const lightnessShift =
    (character.accentLightness - REFERENCE.accentLightness) * ACCENT_LIGHTNESS_TRACKING +
    (character.backgroundLightness - REFERENCE.backgroundLightness) * BACKGROUND_LIGHTNESS_TRACKING;

  return buildRainbowStops(centerH, spec.sweepDir, tone, spread, solid, chromaScale, lightnessShift);
}

function adaptNeutral(spec: NeutralBackdropSpec, character: Character, solid: boolean): string[] {
  const lShift = (character.backgroundLightness - REFERENCE.backgroundLightness) * 0.15;
  const c = Math.min(0.024, character.backgroundChroma * spec.tint * NEUTRAL_TINT);
  const h = character.backgroundHue;
  const l0 = Math.max(0.1, Math.min(0.98, spec.l0 + lShift));
  const l1 = Math.max(0.05, Math.min(0.94, spec.l1 + lShift));

  if (solid) return [toHex((l0 + l1) / 2, c, h)];
  return [toHex(l0, c, h), toHex(l1, c, h)];
}

function adapt(background: Background, theme: Theme): Background {
  const parsed = parsePresetBackdropId(background.id);
  if (!parsed) return background;
  const character = characterOf(theme);
  const stops =
    parsed.kind === "neutral"
      ? adaptNeutral(parsed.spec, character, parsed.solid)
      : adaptRainbow(parsed.spec, parsed.tone, parsed.spread, parsed.solid, character);
  return { ...background, stops };
}

const adapted = new Map<string, Background>();

/**
 * The backdrop as it should look in front of `theme`.
 *
 * Pure in `(background.id, theme.id)` — nothing is stored and nothing is read
 * back — so a share link carrying a backdrop id and a theme id still resolves to
 * the same picture on the other side.
 */
export function themedBackground(background: Background | null, theme: Theme): Background | null {
  if (!background) return null;
  if (isCustomBackgroundId(background.id)) return background;
  const key = `${background.id}:${theme.id}`;
  let result = adapted.get(key);
  if (!result) {
    result = adapt(background, theme);
    adapted.set(key, result);
  }
  return result;
}
