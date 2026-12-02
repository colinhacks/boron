import { clampChroma, converter, formatHex, modeOklch, modeRgb, useMode } from "culori/fn";
import { THEMES, type Theme } from "../core/themes.ts";
import {
  PRESET_SWEEP,
  backdropSpecById,
  isCustomBackgroundId,
  isSolidPresetId,
  type Background,
  type ChromaticBackdropSpec,
  type NeutralBackdropSpec,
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
 * The earlier arc-allocation system forced six backdrops onto gaps between the
 * theme's ANSI accents. That kept swatches harmonious with the theme, but
 * because most terminal palettes only carry six accent families (rarely orange)
 * it stole preset identities: Ember turned crimson-to-brown on Boron and
 * magenta-to-brick on Dracula, Sand turned beige-to-lime, and Mint turned
 * gold-to-olive on Tokyo Night.
 *
 * The replacement keeps both halves — full rainbow coverage *and* theme
 * consistency — via fenced harmonization:
 *
 * - Every chromatic preset stays strictly inside its own non-overlapping OKLCH
 *   hue fence (`[hueMin, hueMax]`). If the theme actually has an accent nearby
 *   (within `PULL_WINDOW`), the preset pulls smoothly toward that accent's
 *   exact flavour (terracotta on Nord, burnt orange on Solarized, buttercream
 *   on Catppuccin); if the theme lacks that hue, it stays anchored on its true
 *   rainbow hue instead of being hijacked by a distant accent.
 * - Saturation blends strongly (`CHROMA_BLEND = 0.80`) toward the theme's own
 *   accent chroma, so Nord's rainbow feels authentically muted and arctic while
 *   VS Code and Dracula stay vivid.
 * - Lightness tracks both the theme's accent lightness and block lightness,
 *   clamped inside each hue's natural luminance band so yellow never goes muddy
 *   and orange never turns brown.
 * - Neutrals adopt a whisper of the theme's background hue and chroma, so
 *   VS Code gets pure greys, Solarized gets petrol-tinted slates, and
 *   Catppuccin gets warm plum-charcoal.
 *
 * Custom fills (`#rrggbb`) and custom gradients (`#a,#b[@deg]`) are never
 * modified: a colour the user explicitly picked is the answer, not a role.
 */

/**
 * The ANSI slots that carry a hue. 0, 7, 8 and 15 are the greys at either end
 * of the palette; averaging them in drags every theme's chroma toward zero and
 * flattens exactly the differences this is trying to measure.
 */
const CHROMATIC_SLOTS = [1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14];

/** Maximum angular distance from a preset's canonical hue at which a theme accent pulls it. */
const PULL_WINDOW = 28;
/** Fraction of the distance closed when a theme accent sits inside `PULL_WINDOW`. */
const PULL_STRENGTH = 0.78;
/** How strongly preset chroma tracks the theme's median accent chroma (0 = fixed, 1 = full ratio). */
const CHROMA_BLEND = 0.8;
/** Lightness tracking against the theme's accents (airy vs earthy) and block background. */
const ACCENT_LIGHTNESS_TRACKING = 0.24;
const BACKGROUND_LIGHTNESS_TRACKING = 0.22;
/** Undertone multiplier for the six neutral presets. */
const NEUTRAL_TINT = 0.9;

/** Shortest signed angle from `a` to `b`, in degrees. */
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
  /** Median chroma of the theme's chromatic accents. */
  accentChroma: number;
  /** Median lightness of the theme's chromatic accents (Catppuccin/Dracula airy, Solarized earthy). */
  accentLightness: number;
  /** Hue of every chromatic ANSI accent on the theme. */
  hues: number[];
  /** Block background in OKLCH — drives lightness tracking and neutral undertones. */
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

/**
 * The middle of the shipped themes, so ordinary palettes stay close to the
 * authored specs while muted, airy, or earthy themes pull into their own
 * character.
 */
const REFERENCE = {
  accentChroma: median(THEMES.map((theme) => characterOf(theme).accentChroma)),
  accentLightness: median(THEMES.map((theme) => characterOf(theme).accentLightness)),
  backgroundLightness: median(THEMES.map((theme) => characterOf(theme).backgroundLightness)),
};

/**
 * Pull a preset's centre hue gently toward the theme's closest accent within
 * `PULL_WINDOW`, with cosine falloff and strict `[hueMin, hueMax]` clamping so
 * no column can ever drift into its neighbour's territory.
 */
function pullHueFenced(spec: ChromaticBackdropSpec, themeHues: readonly number[]): number {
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

function adaptChromatic(spec: ChromaticBackdropSpec, character: Character, solid: boolean): string[] {
  const centerH = pullHueFenced(spec, character.hues);
  const h0 = wrapHue(centerH - spec.sweepDir * (PRESET_SWEEP / 2));
  const h1 = wrapHue(centerH + spec.sweepDir * (PRESET_SWEEP / 2));

  const ratio = REFERENCE.accentChroma > 0 ? character.accentChroma / REFERENCE.accentChroma : 1;
  const cScale = 1 + (ratio - 1) * CHROMA_BLEND;
  const c = Math.max(0.052, spec.chroma * Math.max(0.48, Math.min(1.16, cScale)));

  const lShift =
    (character.accentLightness - REFERENCE.accentLightness) * ACCENT_LIGHTNESS_TRACKING +
    (character.backgroundLightness - REFERENCE.backgroundLightness) * BACKGROUND_LIGHTNESS_TRACKING;
  const l0 = Math.max(spec.minL, Math.min(spec.maxL, spec.l0 + lShift));
  const l1 = Math.max(spec.minL - 0.06, Math.min(spec.maxL - 0.06, spec.l1 + lShift));

  if (solid) return [toHex((l0 + l1) / 2, c, centerH)];
  return [toHex(l0, c, h0), toHex(l1, c * 1.05, h1)];
}

function adaptNeutral(spec: NeutralBackdropSpec, character: Character, solid: boolean): string[] {
  const lShift = (character.backgroundLightness - REFERENCE.backgroundLightness) * (BACKGROUND_LIGHTNESS_TRACKING * 0.7);
  const c = Math.min(0.024, character.backgroundChroma * spec.tint * NEUTRAL_TINT);
  const h = character.backgroundHue;
  const l0 = Math.max(0.1, Math.min(0.98, spec.l0 + lShift));
  const l1 = Math.max(0.05, Math.min(0.94, spec.l1 + lShift));

  if (solid) return [toHex((l0 + l1) / 2, c, h)];
  return [toHex(l0, c, h), toHex(l1, c, h)];
}

function adapt(background: Background, theme: Theme): Background {
  const spec = backdropSpecById(background.id);
  if (!spec) return background;
  const character = characterOf(theme);
  const solid = isSolidPresetId(background.id);
  const stops =
    spec.kind === "neutral"
      ? adaptNeutral(spec, character, solid)
      : adaptChromatic(spec, character, solid);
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
  // Named presets (gradient or `solid:<preset>`) are roles harmonized to the
  // theme; a colour or gradient somebody picked by hand is the answer itself,
  // and adapting it would paint different stops than the picker is showing.
  if (isCustomBackgroundId(background.id)) return background;
  const key = `${background.id}:${theme.id}`;
  let result = adapted.get(key);
  if (!result) {
    result = adapt(background, theme);
    adapted.set(key, result);
  }
  return result;
}
