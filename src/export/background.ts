import { clampChroma, converter, formatHex, modeOklch, modeRgb, useMode } from "culori/fn";

useMode(modeRgb);
useMode(modeOklch);
const toOklch = converter("oklch");

export interface Background {
  id: string;
  name: string;
  /** CSS angle in degrees: 0 points up, increasing clockwise. */
  angle: number;
  stops: readonly string[];
}

/** `null` means a transparent frame — the PNG keeps its alpha channel. */
export const TRANSPARENT_ID = "none";

export const BACKDROP_TONES = ["pastel", "vivid", "deep"] as const;
export type BackdropTone = (typeof BACKDROP_TONES)[number];

/** Default tone sits in the middle of `Pastel | Vivid | Deep`. */
export const DEFAULT_TONE: BackdropTone = "vivid";

/** Hue spread slider bounds, in OKLCH degrees; 90° sits dead-centre. */
export const MIN_HUE_SPREAD = 0;
export const MAX_HUE_SPREAD = 180;
export const DEFAULT_HUE_SPREAD = 90;

/** Fresh visits start on Vivid 90° Purple (cobalt → Boron violet → rose). */
export const DEFAULT_BACKGROUND_ID = "purple";

/** Default diagonal angle for presets and custom gradients that omit `@angle`. */
export const DEFAULT_GRADIENT_ANGLE = 135;

/** Prefix naming the flat solid form of any built-in backdrop preset. */
export const SOLID_PREFIX = "solid:";

export interface RainbowHueSpec {
  readonly kind: "rainbow";
  readonly id: string;
  readonly name: string;
  /** Canonical hue at the centre of the swatch, in OKLCH degrees. */
  readonly hue: number;
  /** Non-overlapping hue fence so theme adaptation never steals a colour's name. */
  readonly hueMin: number;
  readonly hueMax: number;
  /**
   * Which way the gradient travels from top-left to bottom-right:
   * -1 on the warm half (highlights lean warmer toward yellow, shadows deeper),
   * +1 on the cool half (highlights lean toward yellow/cyan, shadows deeper).
   */
  readonly sweepDir: -1 | 1;
}

export interface NeutralBackdropSpec {
  readonly kind: "neutral";
  readonly id: string;
  readonly name: string;
  readonly l0: number;
  readonly l1: number;
  /** Fraction of the theme's background chroma carried as a subtle undertone. */
  readonly tint: number;
}

export type BackdropSpec = RainbowHueSpec | NeutralBackdropSpec;

/**
 * Single-row 8-hue rainbow followed by 6 light-to-dark neutrals.
 *
 * The sidebar renders these in an 8 × 2 grid beside Transparent and Custom
 * (16 swatches total), paired with `Pastel | Vivid | Deep` tone toggles and a
 * live `0°–180°` Hue spread slider that reshapes all eight rainbow swatches in
 * place.
 */
export const RAINBOW_SPECS: readonly RainbowHueSpec[] = [
  { kind: "rainbow", id: "red", name: "Red", hue: 26, hueMin: 20, hueMax: 34, sweepDir: -1 },
  { kind: "rainbow", id: "orange", name: "Orange", hue: 50, hueMin: 42, hueMax: 60, sweepDir: -1 },
  { kind: "rainbow", id: "yellow", name: "Yellow", hue: 95, hueMin: 84, hueMax: 106, sweepDir: -1 },
  { kind: "rainbow", id: "green", name: "Green", hue: 145, hueMin: 132, hueMax: 156, sweepDir: 1 },
  { kind: "rainbow", id: "cyan", name: "Cyan", hue: 204, hueMin: 190, hueMax: 218, sweepDir: 1 },
  { kind: "rainbow", id: "blue", name: "Blue", hue: 254, hueMin: 242, hueMax: 266, sweepDir: 1 },
  { kind: "rainbow", id: "purple", name: "Purple", hue: 297, hueMin: 286, hueMax: 312, sweepDir: 1 },
  { kind: "rainbow", id: "pink", name: "Pink", hue: 344, hueMin: 332, hueMax: 352, sweepDir: 1 },
];

export const NEUTRAL_SPECS: readonly NeutralBackdropSpec[] = [
  { kind: "neutral", id: "snow", name: "Snow", l0: 0.96, l1: 0.89, tint: 0.25 },
  { kind: "neutral", id: "cloud", name: "Cloud", l0: 0.85, l1: 0.73, tint: 0.4 },
  { kind: "neutral", id: "mist", name: "Mist", l0: 0.68, l1: 0.53, tint: 0.55 },
  { kind: "neutral", id: "slate", name: "Slate", l0: 0.51, l1: 0.36, tint: 0.65 },
  { kind: "neutral", id: "graphite", name: "Graphite", l0: 0.37, l1: 0.22, tint: 0.72 },
  { kind: "neutral", id: "ink", name: "Ink", l0: 0.2, l1: 0.11, tint: 0.6 },
];

export const BACKDROP_SPECS: readonly BackdropSpec[] = [...RAINBOW_SPECS, ...NEUTRAL_SPECS];

const RAINBOW_BY_ID = new Map<string, RainbowHueSpec>(RAINBOW_SPECS.map((spec) => [spec.id, spec]));
const NEUTRAL_BY_ID = new Map<string, NeutralBackdropSpec>(NEUTRAL_SPECS.map((spec) => [spec.id, spec]));

interface LegacyAlias {
  readonly name: string;
  readonly hueId: string;
  readonly tone: BackdropTone;
  readonly spread: number;
}

/**
 * Retired preset ids from earlier Boron releases (both the original v1 set and
 * the previous deep rainbow row) kept alive so every share link and stored
 * workspace still resolves cleanly under its original id.
 */
const LEGACY_ALIASES: Readonly<Record<string, LegacyAlias>> = {
  // Original v1 presets (`midnight` is also `V1_DEFAULTS.backdrop` in wire.ts).
  midnight: { name: "Midnight", hueId: "purple", tone: "deep", spread: 18 },
  ember: { name: "Ember", hueId: "orange", tone: "vivid", spread: 18 },
  mint: { name: "Mint", hueId: "green", tone: "vivid", spread: 18 },
  dusk: { name: "Dusk", hueId: "pink", tone: "vivid", spread: 18 },
  sand: { name: "Sand", hueId: "yellow", tone: "deep", spread: 18 },
  arctic: { name: "Arctic", hueId: "cyan", tone: "vivid", spread: 18 },
  // Retired deep-row presets (now expressed as `<hue>:deep`).
  crimson: { name: "Crimson", hueId: "red", tone: "deep", spread: 18 },
  rust: { name: "Rust", hueId: "orange", tone: "deep", spread: 18 },
  amber: { name: "Amber", hueId: "yellow", tone: "deep", spread: 18 },
  forest: { name: "Forest", hueId: "green", tone: "deep", spread: 18 },
  teal: { name: "Teal", hueId: "cyan", tone: "deep", spread: 18 },
  navy: { name: "Navy", hueId: "blue", tone: "deep", spread: 18 },
  plum: { name: "Plum", hueId: "pink", tone: "deep", spread: 18 },
};

interface ToneAnchor {
  readonly h: number;
  /** Natural OKLCH lightness centre for this hue in this tone. */
  readonly l: number;
  /** Lightness fall from highlight end to shadow end at narrow spreads. */
  readonly d: number;
  /** Baseline OKLCH chroma before theme harmonization. */
  readonly c: number;
}

/**
 * Smooth periodic `(L, depth, C)` curves around the OKLCH hue wheel for each
 * tone. Sampling every stop along a wide gradient at its *own* hue's natural
 * luminance keeps yellow luminous, orange glowing, and blue/purple deep —
 * avoiding muddy olive or washed-out pastel midpoints even on 120°–180° arcs.
 */
const TONE_CURVES: Readonly<Record<BackdropTone, readonly ToneAnchor[]>> = {
  deep: [
    { h: 24, l: 0.4, d: 0.15, c: 0.155 },
    { h: 46, l: 0.49, d: 0.15, c: 0.148 },
    { h: 84, l: 0.59, d: 0.15, c: 0.142 },
    { h: 147, l: 0.45, d: 0.16, c: 0.135 },
    { h: 204, l: 0.45, d: 0.16, c: 0.118 },
    { h: 256, l: 0.38, d: 0.15, c: 0.148 },
    { h: 294, l: 0.37, d: 0.16, c: 0.162 },
    { h: 344, l: 0.41, d: 0.15, c: 0.155 },
  ],
  vivid: [
    { h: 26, l: 0.6, d: 0.15, c: 0.195 },
    { h: 50, l: 0.71, d: 0.13, c: 0.18 },
    { h: 95, l: 0.84, d: 0.12, c: 0.168 },
    { h: 145, l: 0.7, d: 0.17, c: 0.172 },
    { h: 204, l: 0.71, d: 0.18, c: 0.132 },
    { h: 254, l: 0.58, d: 0.17, c: 0.188 },
    { h: 297, l: 0.57, d: 0.17, c: 0.2 },
    { h: 344, l: 0.65, d: 0.15, c: 0.192 },
  ],
  pastel: [
    { h: 24, l: 0.82, d: 0.08, c: 0.105 },
    { h: 52, l: 0.86, d: 0.08, c: 0.102 },
    { h: 96, l: 0.92, d: 0.07, c: 0.105 },
    { h: 146, l: 0.87, d: 0.08, c: 0.1 },
    { h: 202, l: 0.88, d: 0.08, c: 0.082 },
    { h: 252, l: 0.83, d: 0.09, c: 0.098 },
    { h: 296, l: 0.83, d: 0.09, c: 0.108 },
    { h: 346, l: 0.85, d: 0.08, c: 0.105 },
  ],
};

const wrapHue = (h: number) => ((h % 360) + 360) % 360;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const oklchHex = (l: number, c: number, h: number) =>
  formatHex(clampChroma({ mode: "oklch", l, c, h: wrapHue(h) }, "oklch"));

/** Sample the natural `(l, d, c)` curve at any OKLCH hue for `tone`. */
export function sampleToneCurve(hueDeg: number, tone: BackdropTone): { l: number; d: number; c: number } {
  const curve = TONE_CURVES[tone];
  const h = wrapHue(hueDeg);
  const n = curve.length;
  for (let i = 0; i < n; i++) {
    const a = curve[i]!;
    const b = curve[(i + 1) % n]!;
    const span = i + 1 < n ? b.h - a.h : b.h + 360 - a.h;
    const off = (((h - a.h) % 360) + 360) % 360;
    if (off <= span) {
      const t = span > 0 ? off / span : 0;
      return { l: lerp(a.l, b.l, t), d: lerp(a.d, b.d, t), c: lerp(a.c, b.c, t) };
    }
  }
  const first = curve[0]!;
  return { l: first.l, d: first.d, c: first.c };
}

/**
 * How many OKLCH stops to emit for a given hue spread so CSS/Canvas/SVG linear
 * RGB interpolation never cuts across the grey centre of the colour wheel.
 */
export function stopCountForSpread(spreadDeg: number): number {
  if (spreadDeg <= 40) return 2;
  if (spreadDeg <= 90) return 3;
  if (spreadDeg <= 140) return 4;
  return 5;
}

/**
 * Render stops along a rainbow hue arc centred at `centerH`. Shared by the
 * unadapted fallback here and the theme-harmonized path in `backdrop.ts`.
 */
export function buildRainbowStops(
  centerH: number,
  sweepDir: -1 | 1,
  tone: BackdropTone,
  spreadDeg: number,
  solid: boolean,
  chromaScale = 1,
  lightnessShift = 0,
): string[] {
  const lTrack = tone === "pastel" ? 0.45 : 1;
  if (solid) {
    const base = sampleToneCurve(centerH, tone);
    const l = Math.max(0.16, Math.min(0.95, base.l + lightnessShift * lTrack));
    const c = Math.max(0.045, base.c * chromaScale);
    return [oklchHex(l, c, centerH)];
  }

  const count = stopCountForSpread(spreadDeg);
  const depthScale = spreadDeg <= 40 ? 1 : lerp(1, 0.45, Math.min(1, (spreadDeg - 40) / 120));
  const stops: string[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const h = wrapHue(centerH + sweepDir * spreadDeg * (t - 0.5));
    const base = sampleToneCurve(h, tone);
    const lOffset = (0.5 - t) * base.d * depthScale + lightnessShift * lTrack;
    const l = Math.max(0.14, Math.min(0.96, base.l + lOffset));
    const c = Math.max(0.045, base.c * chromaScale * (1 + t * 0.04));
    stops.push(oklchHex(l, c, h));
  }
  return stops;
}

export type ParsedPresetBackdrop =
  | {
      readonly kind: "rainbow";
      readonly spec: RainbowHueSpec;
      readonly tone: BackdropTone;
      readonly spread: number;
      readonly solid: boolean;
      readonly id: string;
      readonly name: string;
      readonly legacy: boolean;
    }
  | {
      readonly kind: "neutral";
      readonly spec: NeutralBackdropSpec;
      readonly solid: boolean;
      readonly id: string;
      readonly name: string;
      readonly legacy: false;
    };

const TONE_SET = new Set<string>(BACKDROP_TONES);
const SPREAD_PART = /^\d{1,3}$/;

export function isBackdropTone(value: string): value is BackdropTone {
  return TONE_SET.has(value);
}

function parseSpread(raw: string): number | null {
  if (!SPREAD_PART.test(raw)) return null;
  const value = Number(raw);
  return value >= MIN_HUE_SPREAD && value <= MAX_HUE_SPREAD ? value : null;
}

/**
 * Format a rainbow preset into its single canonical string id:
 * - Solid: `solid:<hue>` (vivid) or `solid:<hue>:<tone>`
 * - Gradient: `<hue>` (vivid + 90°), `<hue>:<tone>` (90°), `<hue>:<spread>` (vivid),
 *   or `<hue>:<tone>:<spread>`
 */
export function formatRainbowBackdropId(
  hueId: string,
  tone: BackdropTone = DEFAULT_TONE,
  spread: number = DEFAULT_HUE_SPREAD,
  solid = false,
): string {
  if (solid) {
    return tone === DEFAULT_TONE ? `${SOLID_PREFIX}${hueId}` : `${SOLID_PREFIX}${hueId}:${tone}`;
  }
  const clamped = Math.max(MIN_HUE_SPREAD, Math.min(MAX_HUE_SPREAD, Math.round(spread)));
  if (tone === DEFAULT_TONE && clamped === DEFAULT_HUE_SPREAD) return hueId;
  if (clamped === DEFAULT_HUE_SPREAD) return `${hueId}:${tone}`;
  if (tone === DEFAULT_TONE) return `${hueId}:${clamped}`;
  return `${hueId}:${tone}:${clamped}`;
}

/**
 * Parse any named backdrop id — current rainbow (with optional tone/spread),
 * neutral, `solid:<preset>`, or retired legacy alias — or `null` if unknown.
 */
export function parsePresetBackdropId(id: string): ParsedPresetBackdrop | null {
  const solid = id.startsWith(SOLID_PREFIX);
  const body = solid ? id.slice(SOLID_PREFIX.length) : id;
  if (!body) return null;

  const parts = body.split(":");
  const head = parts[0]!;

  // 1. Neutral presets take no tone or spread suffix.
  const neutral = NEUTRAL_BY_ID.get(head);
  if (neutral) {
    if (parts.length !== 1) return null;
    return { kind: "neutral", spec: neutral, solid, id, name: neutral.name, legacy: false };
  }

  // 2. Retired legacy ids (e.g. `midnight`, `ember`, `crimson`, `solid:mint`).
  const legacy = LEGACY_ALIASES[head];
  if (legacy) {
    if (parts.length !== 1) return null;
    const spec = RAINBOW_BY_ID.get(legacy.hueId)!;
    return {
      kind: "rainbow",
      spec,
      tone: legacy.tone,
      spread: legacy.spread,
      solid,
      id,
      name: legacy.name,
      legacy: true,
    };
  }

  // 3. Current rainbow hues: `<hue>`, `<hue>:<tone>`, `<hue>:<spread>`, `<hue>:<tone>:<spread>`,
  //    or `solid:<hue>` / `solid:<hue>:<tone>`.
  const rainbow = RAINBOW_BY_ID.get(head);
  if (!rainbow) return null;

  if (solid) {
    if (parts.length === 1) {
      return {
        kind: "rainbow",
        spec: rainbow,
        tone: DEFAULT_TONE,
        spread: DEFAULT_HUE_SPREAD,
        solid: true,
        id: formatRainbowBackdropId(rainbow.id, DEFAULT_TONE, DEFAULT_HUE_SPREAD, true),
        name: rainbow.name,
        legacy: false,
      };
    }
    if (parts.length === 2 && isBackdropTone(parts[1]!)) {
      const tone = parts[1]!;
      return {
        kind: "rainbow",
        spec: rainbow,
        tone,
        spread: DEFAULT_HUE_SPREAD,
        solid: true,
        id: formatRainbowBackdropId(rainbow.id, tone, DEFAULT_HUE_SPREAD, true),
        name: rainbow.name,
        legacy: false,
      };
    }
    return null;
  }

  if (parts.length === 1) {
    return {
      kind: "rainbow",
      spec: rainbow,
      tone: DEFAULT_TONE,
      spread: DEFAULT_HUE_SPREAD,
      solid: false,
      id: rainbow.id,
      name: rainbow.name,
      legacy: false,
    };
  }
  if (parts.length === 2) {
    const second = parts[1]!;
    if (isBackdropTone(second)) {
      return {
        kind: "rainbow",
        spec: rainbow,
        tone: second,
        spread: DEFAULT_HUE_SPREAD,
        solid: false,
        id: formatRainbowBackdropId(rainbow.id, second, DEFAULT_HUE_SPREAD, false),
        name: rainbow.name,
        legacy: false,
      };
    }
    const spread = parseSpread(second);
    if (spread !== null) {
      return {
        kind: "rainbow",
        spec: rainbow,
        tone: DEFAULT_TONE,
        spread,
        solid: false,
        id: formatRainbowBackdropId(rainbow.id, DEFAULT_TONE, spread, false),
        name: rainbow.name,
        legacy: false,
      };
    }
    return null;
  }
  if (parts.length === 3 && isBackdropTone(parts[1]!)) {
    const tone = parts[1]!;
    const spread = parseSpread(parts[2]!);
    if (spread === null) return null;
    return {
      kind: "rainbow",
      spec: rainbow,
      tone,
      spread,
      solid: false,
      id: formatRainbowBackdropId(rainbow.id, tone, spread, false),
      name: rainbow.name,
      legacy: false,
    };
  }
  return null;
}

/**
 * Canonicalize any recognized preset id. Legacy aliases (`midnight`, `mint`, …)
 * keep their original spelling so frozen v1 links round-trip unchanged; current
 * presets fold redundant defaults (`orange:vivid:90` → `orange`).
 */
export function normalizePresetBackdropId(id: string): string | null {
  const parsed = parsePresetBackdropId(id);
  if (!parsed) return null;
  return parsed.legacy ? id : parsed.id;
}

/** Whether `id` names the flat-solid form of a built-in (or legacy) preset. */
export function isSolidPresetId(id: string): boolean {
  const parsed = parsePresetBackdropId(id);
  return parsed !== null && parsed.solid;
}

export function toSolidPresetId(presetId: string): string {
  const parsed = parsePresetBackdropId(presetId);
  if (parsed && parsed.kind === "rainbow" && !parsed.legacy) {
    return formatRainbowBackdropId(parsed.spec.id, parsed.tone, parsed.spread, true);
  }
  return presetId.startsWith(SOLID_PREFIX) ? presetId : `${SOLID_PREFIX}${presetId}`;
}

function parsedPresetToBackground(parsed: ParsedPresetBackdrop): Background {
  if (parsed.kind === "neutral") {
    const c = 0.015 * parsed.spec.tint;
    const h = 264;
    if (parsed.solid) {
      return { id: parsed.id, name: parsed.name, angle: 0, stops: [oklchHex((parsed.spec.l0 + parsed.spec.l1) / 2, c, h)] };
    }
    return {
      id: parsed.id,
      name: parsed.name,
      angle: DEFAULT_GRADIENT_ANGLE,
      stops: [oklchHex(parsed.spec.l0, c, h), oklchHex(parsed.spec.l1, c, h)],
    };
  }
  return {
    id: parsed.id,
    name: parsed.name,
    angle: parsed.solid ? 0 : DEFAULT_GRADIENT_ANGLE,
    stops: buildRainbowStops(parsed.spec.hue, parsed.spec.sweepDir, parsed.tone, parsed.spread, parsed.solid),
  };
}

export const BACKGROUNDS: readonly Background[] = BACKDROP_SPECS.map((spec) =>
  parsedPresetToBackground(parsePresetBackdropId(spec.id)!),
);

/**
 * A backdrop id that *is* a colour — `#ff6600`, `#f60` — is a flat fill someone
 * picked, rather than one of the presets above.
 *
 * Putting the colour in the id is what makes this cost nothing everywhere an id
 * already travels: the stored workspace, the share link and the picker all name
 * a backdrop by string, and none of them needed a second field. It is also the
 * reason a custom backdrop is left untouched by `themedBackground` — presets
 * are *roles* the theme harmonizes, and a colour someone chose is not a role.
 * Picking `#ff6600` means the image contains `#ff6600`.
 *
 * The pattern is the hex half of `isColor` in core/types.ts and has to stay that
 * way: a backdrop ends up in a PNG rather than in an escape sequence, but the
 * picker writes one syntax and both doors should accept the same one.
 */
const FILL_ID = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export function isFillId(id: string): boolean {
  return FILL_ID.test(id);
}

/**
 * A fill id in its one canonical spelling: lowercase, six digits. `#F60` and
 * `#ff6600` are one choice, and two spellings of it would light two swatches in
 * the picker — and the platform colour input only accepts the long form, so a
 * hand-written `#f60` in a link would open the picker on black.
 */
export function normalizeFillId(id: string): string {
  const hex = id.slice(1).toLowerCase();
  return `#${hex.length === 3 ? [...hex].map((digit) => digit + digit).join("") : hex}`;
}

/** Upper bound on custom gradient stops accepted from URLs or storage. */
const MAX_CUSTOM_STOPS = 5;

const ANGLE_PART = /^\d{1,3}$/;

/**
 * Parse a custom linear gradient id: `#rrggbb,#rrggbb[,#rrggbb][@<0-359>]`.
 *
 * Same trick as flat fills above: a comma-separated hex list with an optional
 * `@angle` rides inside the existing string `backdrop` field without needing a
 * v2 wire format, stays hand-writable in a URL, and rejects anything that is
 * not strict hex colours and an integer degree angle.
 */
export function parseCustomGradientId(id: string): { stops: string[]; angle: number } | null {
  if (!id.includes(",")) return null;
  let stopsPart = id;
  let angle = DEFAULT_GRADIENT_ANGLE;
  const at = id.indexOf("@");
  if (at !== -1) {
    const rawAngle = id.slice(at + 1);
    if (!ANGLE_PART.test(rawAngle)) return null;
    angle = Number(rawAngle);
    if (angle < 0 || angle >= 360) return null;
    stopsPart = id.slice(0, at);
  }

  const rawStops = stopsPart.split(",");
  if (rawStops.length < 2 || rawStops.length > MAX_CUSTOM_STOPS) return null;
  const stops: string[] = [];
  for (const raw of rawStops) {
    if (!isFillId(raw)) return null;
    stops.push(normalizeFillId(raw));
  }
  return { stops, angle };
}

export function isCustomGradientId(id: string): boolean {
  return parseCustomGradientId(id) !== null;
}

/**
 * Format custom gradient stops and angle in their single canonical spelling:
 * lowercase 6-digit hex stops separated by `,`, with `@<angle>` omitted at the
 * default 135°.
 */
export function formatCustomGradientId(stops: readonly string[], angle = DEFAULT_GRADIENT_ANGLE): string {
  const normalized = stops.map(normalizeFillId);
  const wrapped = ((Math.round(angle) % 360) + 360) % 360;
  return wrapped === DEFAULT_GRADIENT_ANGLE ? normalized.join(",") : `${normalized.join(",")}@${wrapped}`;
}

export function normalizeCustomGradientId(id: string): string | null {
  const parsed = parseCustomGradientId(id);
  return parsed ? formatCustomGradientId(parsed.stops, parsed.angle) : null;
}

/** Whether `id` is a user-authored fill or custom gradient rather than a preset. */
export function isCustomBackgroundId(id: string): boolean {
  return isFillId(id) || isCustomGradientId(id);
}

/**
 * Derive a harmonious darker/shifted companion stop when turning a single flat
 * hex colour into a two-stop gradient.
 */
export function companionStop(hex: string): string {
  const c = toOklch(hex);
  if (!c) return "#1d4ed8";
  const hue = c.h ?? 264;
  const l = c.l > 0.28 ? Math.max(0.12, c.l - 0.16) : Math.min(0.85, c.l + 0.18);
  const shift = c.c > 0.03 ? (hue < 120 ? -16 : 16) : 0;
  return oklchHex(l, c.c, hue + shift);
}

/**
 * Perceptual OKLCH midpoint between two hex stops, used when inserting a middle
 * stop in the custom gradient editor.
 */
export function midpointStop(a: string, b: string): string {
  const ca = toOklch(a);
  const cb = toOklch(b);
  if (!ca || !cb) return a;
  const l = (ca.l + cb.l) / 2;
  const c = (ca.c + cb.c) / 2;
  if (ca.h === undefined || cb.h === undefined) return oklchHex(l, c, ca.h ?? cb.h ?? 264);
  const delta = ((((cb.h - ca.h) % 360) + 540) % 360) - 180;
  return oklchHex(l, c, ca.h + delta / 2);
}

/**
 * The backdrop a fill id names: one stop, because a fill is one colour. Both
 * exporters already handle a single-stop ramp, and `flatColor` below is what
 * keeps them from having to — a flat fill is drawn as a flat fill.
 */
export function fillBackground(color: string): Background {
  return { id: color, name: color, angle: 0, stops: [color] };
}

/** The single colour this backdrop is drawn in, or `null` if it is a ramp. */
export function flatColor(background: Background): string | null {
  return background.stops.length === 1 ? background.stops[0]! : null;
}

export function backgroundById(id: string): Background | null {
  if (isFillId(id)) return fillBackground(normalizeFillId(id));
  const gradient = parseCustomGradientId(id);
  if (gradient) {
    return {
      id: formatCustomGradientId(gradient.stops, gradient.angle),
      name: "Custom",
      angle: gradient.angle,
      stops: gradient.stops,
    };
  }
  const parsed = parsePresetBackdropId(id);
  return parsed ? parsedPresetToBackground(parsed) : null;
}

export function backgroundCss(background: Background | null): string {
  if (!background) return "transparent";
  const flat = flatColor(background);
  // Not a one-stop `linear-gradient()`: CSS requires two, and a browser drops
  // the whole declaration rather than the surplus — the preview would lose its
  // backdrop while both exporters kept theirs.
  if (flat) return flat;
  return `linear-gradient(${background.angle}deg, ${background.stops.join(", ")})`;
}

/**
 * The gradient line for a CSS angle, in canvas coordinates. CSS measures from
 * "up" and turns clockwise, and the line is sized so the gradient reaches the
 * corners exactly — the same geometry a browser uses.
 */
export function gradientEndpoints(
  angle: number,
  width: number,
  height: number,
): { x0: number; y0: number; x1: number; y1: number } {
  const radians = (angle * Math.PI) / 180;
  const dx = Math.sin(radians);
  const dy = -Math.cos(radians);
  const length = Math.abs(width * dx) + Math.abs(height * dy);
  const cx = width / 2;
  const cy = height / 2;
  return {
    x0: cx - (dx * length) / 2,
    y0: cy - (dy * length) / 2,
    x1: cx + (dx * length) / 2,
    y1: cy + (dy * length) / 2,
  };
}
