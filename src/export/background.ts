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

export const DEFAULT_BACKGROUND_ID = "midnight";

/** Default diagonal angle for presets and custom gradients that omit `@angle`. */
export const DEFAULT_GRADIENT_ANGLE = 135;

/** Prefix naming the flat solid form of any built-in backdrop preset. */
export const SOLID_PREFIX = "solid:";

/**
 * Authored hue travel for each rainbow preset, centred on its hue and split
 * evenly across the two stops. Wide sweeps (the old 55°) dragged one swatch
 * across two different named colours (red into brown, beige into lime, green
 * into teal); 18° keeps depth and warmth inside a single hue family.
 */
export const PRESET_SWEEP = 18;

export interface ChromaticBackdropSpec {
  readonly kind: "chromatic";
  readonly id: string;
  readonly name: string;
  /** Canonical hue at the centre of the swatch, in OKLCH degrees. */
  readonly hue: number;
  /** Non-overlapping hue fence so theme adaptation never steals a colour's name. */
  readonly hueMin: number;
  readonly hueMax: number;
  /**
   * Which way the gradient shifts from light stop to dark stop:
   * -1 on the warm half (highlights lean warmer toward yellow, shadows deeper),
   * +1 on the cool half (highlights lean toward yellow/cyan, shadows deeper).
   */
  readonly sweepDir: -1 | 1;
  /** Natural OKLCH lightness of the lighter and darker stops. */
  readonly l0: number;
  readonly l1: number;
  /** Baseline OKLCH chroma before theme harmonization. */
  readonly chroma: number;
  /** Per-hue luminance bounds so yellow never browns and orange never muddies. */
  readonly minL: number;
  readonly maxL: number;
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

export type BackdropSpec = ChromaticBackdropSpec | NeutralBackdropSpec;

/**
 * Two-row spectrum (8 vivid + 8 deep) followed by 6 light-to-dark neutrals.
 *
 * The sidebar renders these in an 8 × 3 grid beside Transparent and Custom
 * (24 swatches total). Every chromatic column sits inside a strict,
 * non-overlapping OKLCH hue fence at its hue's natural peak luminance — so
 * yellow stays luminous yellow, orange stays glowing orange, and green stays
 * true green — while `themedBackground` in `backdrop.ts` harmonizes each preset
 * to the active theme's saturation, lightness, nearby accents, and undertone.
 */
export const BACKDROP_SPECS: readonly BackdropSpec[] = [
  // Row 1 — Vivid rainbow
  { kind: "chromatic", id: "red", name: "Red", hue: 26, hueMin: 20, hueMax: 34, sweepDir: -1, l0: 0.67, l1: 0.52, chroma: 0.195, minL: 0.47, maxL: 0.78 },
  { kind: "chromatic", id: "orange", name: "Orange", hue: 50, hueMin: 42, hueMax: 60, sweepDir: -1, l0: 0.77, l1: 0.64, chroma: 0.18, minL: 0.59, maxL: 0.85 },
  { kind: "chromatic", id: "yellow", name: "Yellow", hue: 95, hueMin: 84, hueMax: 106, sweepDir: -1, l0: 0.9, l1: 0.78, chroma: 0.168, minL: 0.74, maxL: 0.94 },
  { kind: "chromatic", id: "green", name: "Green", hue: 145, hueMin: 132, hueMax: 156, sweepDir: 1, l0: 0.79, l1: 0.61, chroma: 0.172, minL: 0.55, maxL: 0.87 },
  { kind: "chromatic", id: "cyan", name: "Cyan", hue: 204, hueMin: 190, hueMax: 218, sweepDir: 1, l0: 0.8, l1: 0.61, chroma: 0.132, minL: 0.55, maxL: 0.88 },
  { kind: "chromatic", id: "blue", name: "Blue", hue: 254, hueMin: 242, hueMax: 266, sweepDir: 1, l0: 0.66, l1: 0.49, chroma: 0.188, minL: 0.44, maxL: 0.79 },
  { kind: "chromatic", id: "purple", name: "Purple", hue: 297, hueMin: 286, hueMax: 312, sweepDir: 1, l0: 0.65, l1: 0.48, chroma: 0.2, minL: 0.43, maxL: 0.79 },
  { kind: "chromatic", id: "pink", name: "Pink", hue: 344, hueMin: 332, hueMax: 352, sweepDir: 1, l0: 0.72, l1: 0.57, chroma: 0.192, minL: 0.51, maxL: 0.84 },
  // Row 2 — Deep rainbow
  { kind: "chromatic", id: "crimson", name: "Crimson", hue: 24, hueMin: 18, hueMax: 33, sweepDir: -1, l0: 0.48, l1: 0.33, chroma: 0.155, minL: 0.27, maxL: 0.56 },
  { kind: "chromatic", id: "rust", name: "Rust", hue: 46, hueMin: 38, hueMax: 56, sweepDir: -1, l0: 0.57, l1: 0.42, chroma: 0.148, minL: 0.36, maxL: 0.65 },
  { kind: "chromatic", id: "amber", name: "Amber", hue: 84, hueMin: 76, hueMax: 96, sweepDir: -1, l0: 0.67, l1: 0.52, chroma: 0.142, minL: 0.46, maxL: 0.75 },
  { kind: "chromatic", id: "forest", name: "Forest", hue: 147, hueMin: 134, hueMax: 158, sweepDir: 1, l0: 0.54, l1: 0.37, chroma: 0.135, minL: 0.3, maxL: 0.62 },
  { kind: "chromatic", id: "teal", name: "Teal", hue: 204, hueMin: 190, hueMax: 218, sweepDir: 1, l0: 0.54, l1: 0.37, chroma: 0.118, minL: 0.3, maxL: 0.62 },
  { kind: "chromatic", id: "navy", name: "Navy", hue: 256, hueMin: 244, hueMax: 268, sweepDir: 1, l0: 0.46, l1: 0.3, chroma: 0.148, minL: 0.24, maxL: 0.55 },
  { kind: "chromatic", id: "midnight", name: "Midnight", hue: 294, hueMin: 282, hueMax: 310, sweepDir: 1, l0: 0.46, l1: 0.29, chroma: 0.162, minL: 0.23, maxL: 0.55 },
  { kind: "chromatic", id: "plum", name: "Plum", hue: 344, hueMin: 332, hueMax: 353, sweepDir: 1, l0: 0.49, l1: 0.33, chroma: 0.155, minL: 0.27, maxL: 0.57 },
  // Row 3 — Light-to-dark neutrals
  { kind: "neutral", id: "snow", name: "Snow", l0: 0.96, l1: 0.89, tint: 0.25 },
  { kind: "neutral", id: "cloud", name: "Cloud", l0: 0.85, l1: 0.73, tint: 0.4 },
  { kind: "neutral", id: "mist", name: "Mist", l0: 0.68, l1: 0.53, tint: 0.55 },
  { kind: "neutral", id: "slate", name: "Slate", l0: 0.51, l1: 0.36, tint: 0.65 },
  { kind: "neutral", id: "graphite", name: "Graphite", l0: 0.37, l1: 0.22, tint: 0.72 },
  { kind: "neutral", id: "ink", name: "Ink", l0: 0.2, l1: 0.11, tint: 0.6 },
];

const SPEC_BY_ID = new Map<string, BackdropSpec>(BACKDROP_SPECS.map((spec) => [spec.id, spec]));

/**
 * Retired preset ids kept alive so every v1 share link and stored workspace
 * carrying one still resolves cleanly to its closest rainbow spec under its
 * original id. `midnight`, `graphite` and `ink` are still first-class members
 * of `BACKDROP_SPECS` above.
 */
const LEGACY_ALIASES: Readonly<Record<string, { name: string; target: string }>> = {
  ember: { name: "Ember", target: "orange" },
  mint: { name: "Mint", target: "green" },
  dusk: { name: "Dusk", target: "pink" },
  sand: { name: "Sand", target: "amber" },
  arctic: { name: "Arctic", target: "cyan" },
};

const wrapHue = (h: number) => ((h % 360) + 360) % 360;

const oklchHex = (l: number, c: number, h: number) =>
  formatHex(clampChroma({ mode: "oklch", l, c, h: wrapHue(h) }, "oklch"));

function specToBackground(spec: BackdropSpec, id = spec.id, name = spec.name, solid = false): Background {
  if (spec.kind === "neutral") {
    const c = 0.015 * spec.tint;
    const h = 264;
    if (solid) {
      return { id, name, angle: 0, stops: [oklchHex((spec.l0 + spec.l1) / 2, c, h)] };
    }
    return {
      id,
      name,
      angle: DEFAULT_GRADIENT_ANGLE,
      stops: [oklchHex(spec.l0, c, h), oklchHex(spec.l1, c, h)],
    };
  }
  if (solid) {
    return { id, name, angle: 0, stops: [oklchHex((spec.l0 + spec.l1) / 2, spec.chroma, spec.hue)] };
  }
  const h0 = wrapHue(spec.hue - spec.sweepDir * (PRESET_SWEEP / 2));
  const h1 = wrapHue(spec.hue + spec.sweepDir * (PRESET_SWEEP / 2));
  return {
    id,
    name,
    angle: DEFAULT_GRADIENT_ANGLE,
    stops: [oklchHex(spec.l0, spec.chroma, h0), oklchHex(spec.l1, spec.chroma * 1.05, h1)],
  };
}

export const BACKGROUNDS: readonly Background[] = BACKDROP_SPECS.map((spec) => specToBackground(spec));

const BACKGROUND_BY_ID = new Map<string, Background>(BACKGROUNDS.map((background) => [background.id, background]));

const LEGACY_BY_ID = new Map<string, Background>(
  Object.entries(LEGACY_ALIASES).map(([id, { name, target }]) => [
    id,
    specToBackground(SPEC_BY_ID.get(target)!, id, name),
  ]),
);

/**
 * Look up the authored spec for any named preset id — current, legacy, or
 * `solid:<preset>`. Returns `null` for transparent and custom backdrops.
 */
export function backdropSpecById(id: string): BackdropSpec | null {
  const bare = solidPresetTarget(id) ?? id;
  const direct = SPEC_BY_ID.get(bare);
  if (direct) return direct;
  const legacy = LEGACY_ALIASES[bare];
  return legacy ? SPEC_BY_ID.get(legacy.target) ?? null : null;
}

/** Whether `id` names the flat-solid form of a built-in (or legacy) preset. */
export function isSolidPresetId(id: string): boolean {
  return solidPresetTarget(id) !== null;
}

/** The underlying preset id of a `solid:<preset>` id, or `null` if it is not one. */
export function solidPresetTarget(id: string): string | null {
  if (!id.startsWith(SOLID_PREFIX)) return null;
  const target = id.slice(SOLID_PREFIX.length);
  return SPEC_BY_ID.has(target) || target in LEGACY_ALIASES ? target : null;
}

export function toSolidPresetId(presetId: string): string {
  return `${SOLID_PREFIX}${presetId}`;
}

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
    // Reject multiple `@` signs or anything other than 0-359 integer degrees.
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
  // Move darker unless the starting colour is already near-black, in which case
  // lift the companion so the gradient stays visible.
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
  const solidTarget = solidPresetTarget(id);
  if (solidTarget) {
    const spec = backdropSpecById(solidTarget)!;
    const name = LEGACY_ALIASES[solidTarget]?.name ?? spec.name;
    return specToBackground(spec, id, name, true);
  }
  return BACKGROUND_BY_ID.get(id) ?? LEGACY_BY_ID.get(id) ?? null;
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
