import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  HIGHLIGHT_LANGUAGES,
  languageLabel,
  type HighlightChoice,
  type LanguageId,
} from "../core/highlight.ts";
import { THEMES, type Theme } from "../core/themes.ts";
import {
  BACKGROUNDS,
  DEFAULT_BACKGROUND_ID,
  DEFAULT_GRADIENT_ANGLE,
  TRANSPARENT_ID,
  backgroundById,
  backgroundCss,
  companionStop,
  formatCustomGradientId,
  isCustomBackgroundId,
  isCustomGradientId,
  isFillId,
  isSolidPresetId,
  midpointStop,
  normalizeFillId,
  solidPresetTarget,
  toSolidPresetId,
  type Background,
} from "../export/background.ts";
import { themedBackground } from "../export/backdrop.ts";
import { FONT_FAMILY } from "../export/fonts.ts";
import {
  ASPECT_PRESETS,
  MAX_COLUMNS,
  MAX_TITLE_LENGTH,
  MIN_COLUMNS,
  aspectById,
  type FrameSettings,
} from "../export/layout.ts";

type BackdropMode = "gradient" | "solid";

const QUICK_ANGLES: readonly { deg: number; label: string }[] = [
  { deg: 45, label: "45°" },
  { deg: 90, label: "90°" },
  { deg: 135, label: "135°" },
  { deg: 180, label: "180°" },
];

const SIX_DIGIT_HEX = /^#[0-9a-f]{6}$/i;

/**
 * The eyedropper that marks the custom swatch in the backdrop grid.
 *
 * White with a dark halo painted beneath the fill (`paint-order: stroke`), so
 * it stays legible over the rainbow wheel and over whatever colour or gradient
 * the reader picks — including `#ffff00` and `#000000`.
 */
function Dropper() {
  return (
    <svg className="background-swatch__dropper" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
      <path d="M20.5 3.5a2.6 2.6 0 0 0-3.7 0l-2.4 2.4-1-1-2.2 2.2 6.7 6.7 2.2-2.2-1-1 2.4-2.4a2.6 2.6 0 0 0 0-3.7z" />
      <path d="M11.1 9.9 4 17l-1 4 4-1 7.1-7.1z" />
    </svg>
  );
}

/**
 * All drawer icons share a 16-unit viewBox rendered at 12px with a 1.7 stroke
 * (1.275px painted weight), so every action and direction control reads as one
 * family.
 */
function SwapIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 5.5h10M10.5 3l2.5 2.5L10.5 8" />
      <path d="M13 10.5H3M5.5 8 3 10.5 5.5 13" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <path d="M8 3.25v9.5M3.25 8h9.5" />
    </svg>
  );
}

function MinusIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <path d="M3.25 8h9.5" />
    </svg>
  );
}

/** Upward arrow rotated by CSS degrees so each preset points along its exact CSS gradient line. */
function AngleArrow({ deg }: { deg: number }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="12"
      height="12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ transform: `rotate(${deg}deg)` }}
      aria-hidden="true"
    >
      <path d="M8 12.75V3.25M4.5 6.75 8 3.25l3.5 3.5" />
    </svg>
  );
}

function StopHexInput({
  color,
  label,
  onChange,
}: {
  color: string;
  label: string;
  onChange: (hex: string) => void;
}) {
  const [draft, setDraft] = useState(color);

  useEffect(() => {
    setDraft(color);
  }, [color]);

  const commit = (raw: string, allowShort: boolean) => {
    const trimmed = raw.trim();
    const prefixed = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
    if (SIX_DIGIT_HEX.test(prefixed) || (allowShort && isFillId(prefixed))) {
      const normalized = normalizeFillId(prefixed);
      setDraft(normalized);
      if (normalized !== color) onChange(normalized);
      return true;
    }
    return false;
  };

  return (
    <div className="stop-pill">
      <span className="stop-pill__swatch" style={{ background: color }}>
        <input
          type="color"
          className="stop-pill__picker"
          aria-label={label}
          value={color}
          onChange={(event) => onChange(normalizeFillId(event.target.value))}
        />
      </span>
      <input
        type="text"
        className="stop-pill__hex"
        style={{ fontFamily: FONT_FAMILY }}
        aria-label={`${label} hex`}
        value={draft}
        maxLength={7}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          commit(next, false);
        }}
        onBlur={() => {
          if (!commit(draft, true)) setDraft(color);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            if (!commit(draft, true)) setDraft(color);
            event.currentTarget.blur();
          }
        }}
      />
    </div>
  );
}

function Field({
  label,
  hint,
  locked,
  children,
}: {
  label: string;
  hint?: string;
  locked?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={`field${locked ? " field--locked" : ""}`}>
      <span className="field__label">
        {label}
        {hint ? <span className="field__hint">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  /** Why the control is off, shown in place of the value. Absent means it is on. */
  lockedHint?: string | undefined;
  onChange: (value: number) => void;
}

function Slider({ label, value, min, max, step = 1, suffix = "px", lockedHint, onChange }: SliderProps) {
  return (
    // The hint says why rather than blanking to a dash: a dimmed control that
    // does not account for itself reads as broken rather than as switched off.
    <Field label={label} hint={lockedHint ?? `${value}${suffix}`} locked={lockedHint !== undefined}>
      <input
        type="range"
        name={label.toLowerCase().replace(/\s+/g, "-")}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={lockedHint !== undefined}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </Field>
  );
}

interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function Switch({ label, checked, onChange }: SwitchProps) {
  return (
    <span className="switch">
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="switch__track" aria-hidden="true" />
      <span className="switch__thumb" aria-hidden="true" />
    </span>
  );
}

export interface SidebarProps {
  theme: Theme;
  onThemeChange: (id: string) => void;
  background: Background | null;
  onBackgroundChange: (id: string) => void;
  frame: FrameSettings;
  onFrameChange: (patch: Partial<FrameSettings>) => void;
  highlight: HighlightChoice;
  /** What the last paste was detected as, named on the auto option. */
  detectedLanguage: LanguageId | null;
  onHighlightChange: (choice: HighlightChoice) => void;
}

export function Sidebar({
  theme,
  onThemeChange,
  background,
  onBackgroundChange,
  frame,
  onFrameChange,
  highlight,
  detectedLanguage,
  onHighlightChange,
}: SidebarProps) {
  const aspect = aspectById(frame.aspect);
  const [customOpen, setCustomOpen] = useState(false);
  // Used only when Transparent is active so toggling Gradient / Solid still
  // flips the swatch grid preview between both styles.
  const [preferredMode, setPreferredMode] = useState<BackdropMode>("gradient");
  // Remembers the full custom gradient across a Gradient → Solid → Gradient
  // toggle so switching to Solid and back does not discard the other stops.
  const rememberedGradient = useRef<{ stops: string[]; angle: number } | null>(null);

  const isCustom = background !== null && isCustomBackgroundId(background.id);
  const isFlat = background !== null && (isFillId(background.id) || isSolidPresetId(background.id));
  const mode: BackdropMode = background === null ? preferredMode : isFlat ? "solid" : "gradient";

  const fallbackBackdrop = themedBackground(backgroundById(DEFAULT_BACKGROUND_ID), theme)!;
  const activeStops: string[] =
    background && background.stops.length >= 2
      ? [...background.stops]
      : background && background.stops.length === 1
        ? [background.stops[0]!, companionStop(background.stops[0]!)]
        : [...fallbackBackdrop.stops];
  const activeAngle =
    background && background.stops.length >= 2 ? background.angle : DEFAULT_GRADIENT_ANGLE;
  const activeSolid =
    background?.stops[0] ??
    themedBackground(backgroundById(toSolidPresetId(DEFAULT_BACKGROUND_ID)), theme)?.stops[0] ??
    "#000000";

  const switchMode = (next: BackdropMode) => {
    setPreferredMode(next);
    if (next === mode || !background) return;

    if (next === "solid") {
      if (isCustomGradientId(background.id)) {
        rememberedGradient.current = { stops: [...background.stops], angle: background.angle };
        onBackgroundChange(normalizeFillId(background.stops[0]!));
      } else if (!isFillId(background.id) && !isSolidPresetId(background.id)) {
        onBackgroundChange(toSolidPresetId(background.id));
      }
      return;
    }

    // Switching Solid -> Gradient
    const presetTarget = solidPresetTarget(background.id);
    if (presetTarget) {
      onBackgroundChange(presetTarget);
    } else if (isFillId(background.id)) {
      const saved = rememberedGradient.current;
      if (saved && saved.stops[0] === background.id) {
        onBackgroundChange(formatCustomGradientId(saved.stops, saved.angle));
      } else {
        onBackgroundChange(
          formatCustomGradientId([background.id, companionStop(background.id)], DEFAULT_GRADIENT_ANGLE),
        );
      }
    }
  };

  const updateCustomGradient = (stops: readonly string[], angle: number) => {
    const id = formatCustomGradientId(stops, angle);
    rememberedGradient.current = { stops: stops.map(normalizeFillId), angle };
    onBackgroundChange(id);
  };

  const toggleCustomDrawer = () => {
    if (customOpen) {
      setCustomOpen(false);
      return;
    }
    // Opening from Transparent seeds a live custom backdrop right away so the
    // canvas immediately reflects what the drawer shows. Opening from a preset
    // keeps the preset intact until a stop or angle is actually changed.
    if (background === null) {
      if (mode === "solid") {
        onBackgroundChange(activeSolid);
      } else {
        updateCustomGradient(activeStops, activeAngle);
      }
    }
    setCustomOpen(true);
  };

  return (
    <aside className="sidebar">
      <section className="panel">
        <div className="panel__header">
          <h2 className="panel__title">Title bar</h2>
          <Switch
            label="Title bar"
            checked={frame.showChrome}
            onChange={(showChrome) => onFrameChange({ showChrome })}
          />
        </div>
        {frame.showChrome ? (
          // No label — the panel heading and the toggle beside it already say
          // what this is, and the box only exists while the title bar is on.
          <input
            type="text"
            name="window-title"
            className="text-input"
            aria-label="Title"
            // Matches the clamp in `sanitizeFrame`. Without it the clamp fires
            // on a real title, and the block a link opens is narrower than the
            // one that was shared — the chrome widens to fit the title.
            maxLength={MAX_TITLE_LENGTH}
            value={frame.title}
            placeholder="zsh — boron"
            onChange={(event) => onFrameChange({ title: event.target.value })}
          />
        ) : null}
      </section>

      <section className="panel">
        <h2 className="panel__title">Theme</h2>
        <div className="theme-grid">
          {THEMES.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              className={`theme-card${candidate.id === theme.id ? " theme-card--active" : ""}`}
              onClick={() => onThemeChange(candidate.id)}
              style={{ background: candidate.background }}
            >
              <span className="theme-card__dots">
                {[1, 2, 3, 4, 6].map((index) => (
                  <i key={index} style={{ background: candidate.ansi[index] }} />
                ))}
              </span>
              <span className="theme-card__name" style={{ color: candidate.foreground }}>
                {candidate.name}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/*
        Next to the theme, because the two answer the same question from
        different ends: the theme decides what `green` looks like, and this
        decides which words are green in the first place.
      */}
      <section className="panel">
        <h2 className="panel__title">Syntax</h2>
        <select
          className="text-input select-input"
          aria-label="Syntax highlighting"
          value={highlight}
          onChange={(event) => onHighlightChange(event.target.value as HighlightChoice)}
        >
          <option value="auto">
            {detectedLanguage ? `Auto-detect (${languageLabel(detectedLanguage)})` : "Auto-detect"}
          </option>
          {/*
            Named for what it *is* rather than for what it turns off. This is
            what a paste carrying escape codes selects, and those colours have
            an author — calling the option "None" would invite someone to read
            it as "no colours" and clear a picture they were handed.
          */}
          <option value="ansi">Custom (ANSI)</option>
          <optgroup label="Language">
            {HIGHLIGHT_LANGUAGES.map((language) => (
              <option key={language.id} value={language.id}>
                {language.label}
              </option>
            ))}
          </optgroup>
        </select>
      </section>

      <section className="panel">
        <div className="panel__header">
          <h2 className="panel__title">Backdrop</h2>
          <div className="backdrop-mode" role="group" aria-label="Backdrop style">
            <button
              type="button"
              className={`backdrop-mode__btn${mode === "gradient" ? " backdrop-mode__btn--active" : ""}`}
              aria-pressed={mode === "gradient"}
              onClick={() => switchMode("gradient")}
            >
              Gradient
            </button>
            <button
              type="button"
              className={`backdrop-mode__btn${mode === "solid" ? " backdrop-mode__btn--active" : ""}`}
              aria-pressed={mode === "solid"}
              onClick={() => switchMode("solid")}
            >
              Solid
            </button>
          </div>
        </div>

        <div className="background-grid">
          {BACKGROUNDS.map((candidate) => {
            const targetId = mode === "solid" ? toSolidPresetId(candidate.id) : candidate.id;
            const preview = themedBackground(
              mode === "solid" ? backgroundById(targetId) : candidate,
              theme,
            );
            const isActive = background?.id === targetId;
            return (
              <button
                key={candidate.id}
                type="button"
                title={candidate.name}
                aria-label={candidate.name}
                aria-pressed={isActive}
                className={`background-swatch${isActive ? " background-swatch--active" : ""}`}
                style={{ background: backgroundCss(preview) }}
                onClick={() => {
                  onBackgroundChange(targetId);
                  setCustomOpen(false);
                }}
              />
            );
          })}
          <button
            type="button"
            title="Transparent"
            aria-label="Transparent"
            aria-pressed={background === null}
            className={`background-swatch background-swatch--none${background === null ? " background-swatch--active" : ""}`}
            onClick={() => {
              onBackgroundChange(TRANSPARENT_ID);
              setCustomOpen(false);
            }}
          />
          <button
            type="button"
            title={isCustom ? `Custom ${background.id}` : mode === "solid" ? "Custom colour" : "Custom gradient"}
            aria-label={mode === "solid" ? "Custom colour" : "Custom gradient"}
            aria-expanded={customOpen}
            className={`background-swatch background-swatch--custom${isCustom ? " background-swatch--active" : customOpen ? " background-swatch--open" : ""}`}
            style={isCustom ? { background: backgroundCss(background) } : undefined}
            onClick={toggleCustomDrawer}
          >
            <Dropper />
          </button>
        </div>

        {customOpen ? (
          <div className="backdrop-custom">
            {mode === "solid" ? (
              <StopHexInput
                color={activeSolid}
                label="Backdrop colour"
                onChange={(hex) => onBackgroundChange(hex)}
              />
            ) : (
              <>
                <div className="backdrop-custom__row">
                  <span className="backdrop-custom__label">Stops</span>
                  <div className="backdrop-custom__actions">
                    <button
                      type="button"
                      className="backdrop-icon-btn"
                      title="Reverse gradient"
                      aria-label="Reverse gradient"
                      onClick={() => updateCustomGradient([...activeStops].reverse(), activeAngle)}
                    >
                      <SwapIcon />
                    </button>
                    <button
                      type="button"
                      className="backdrop-icon-btn"
                      title={activeStops.length < 3 ? "Add middle stop" : "Remove middle stop"}
                      aria-label={activeStops.length < 3 ? "Add middle stop" : "Remove middle stop"}
                      onClick={() => {
                        if (activeStops.length < 3) {
                          const mid = midpointStop(activeStops[0]!, activeStops[1]!);
                          updateCustomGradient([activeStops[0]!, mid, activeStops[1]!], activeAngle);
                        } else {
                          updateCustomGradient([activeStops[0]!, activeStops.at(-1)!], activeAngle);
                        }
                      }}
                    >
                      {activeStops.length < 3 ? <PlusIcon /> : <MinusIcon />}
                    </button>
                  </div>
                </div>

                <div className="backdrop-stops">
                  {activeStops.map((hex, index) => (
                    <StopHexInput
                      key={index}
                      color={hex}
                      label={`Stop ${index + 1}`}
                      onChange={(nextHex) => {
                        const next = [...activeStops];
                        next[index] = nextHex;
                        updateCustomGradient(next, activeAngle);
                      }}
                    />
                  ))}
                </div>

                <div className="backdrop-angle">
                  <div className="backdrop-custom__row">
                    <span className="backdrop-custom__label">Angle</span>
                    <span className="backdrop-custom__value">{activeAngle}°</span>
                  </div>
                  <div className="backdrop-angle__controls">
                    <input
                      type="range"
                      name="backdrop-angle"
                      aria-label="Gradient angle"
                      min={0}
                      max={355}
                      step={5}
                      value={activeAngle}
                      onChange={(event) => updateCustomGradient(activeStops, Number(event.target.value))}
                    />
                    <div className="backdrop-angle__presets">
                      {QUICK_ANGLES.map(({ deg, label }) => (
                        <button
                          key={deg}
                          type="button"
                          className={`backdrop-icon-btn${activeAngle === deg ? " backdrop-icon-btn--active" : ""}`}
                          title={label}
                          aria-label={`Angle ${label}`}
                          aria-pressed={activeAngle === deg}
                          onClick={() => updateCustomGradient(activeStops, deg)}
                        >
                          <AngleArrow deg={deg} />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        ) : null}
      </section>

      {/*
        No heading. Each control below names itself in the same small caps a
        panel title uses, so "Window" would only have been a second label over
        five labels — and the sliders are legible in a way that a group needs a
        name to be: nobody reads "Padding" and wonders what it is padding.
      */}
      <section className="panel">
        {/*
          First, because it is the one control here that decides what the others
          can still do: everything below sizes a block, and this decides whether
          the image is sized by that block or fixed from the outside.
        */}
        <Field label="Aspect ratio" hint={aspect ? `${aspect.width} × ${aspect.height}` : "fits the content"}>
          <div className="aspect-row">
            {[null, ...ASPECT_PRESETS].map((candidate) => (
              <button
                key={candidate?.id ?? "free"}
                type="button"
                // The ring, not the accent: this is a set you pick one of, like
                // a theme or a backdrop, and the accent means action here.
                className={`aspect-chip${candidate?.id === frame.aspect ? " aspect-chip--active" : ""}`}
                aria-pressed={candidate?.id === frame.aspect}
                onClick={() => onFrameChange({ aspect: candidate?.id ?? null })}
              >
                {candidate?.label ?? "Free"}
              </button>
            ))}
          </div>
        </Field>
        <Slider
          label="Width"
          value={frame.columns}
          min={MIN_COLUMNS}
          max={MAX_COLUMNS}
          suffix=" cols"
          onChange={(columns) => onFrameChange({ columns })}
        />
        <Slider
          label="Corner radius"
          value={frame.radius}
          min={0}
          max={28}
          onChange={(radius) => onFrameChange({ radius })}
        />
        <Slider
          label="Padding"
          value={frame.framePadding}
          min={0}
          max={140}
          // A fixed canvas leaves whatever it leaves around the block, so there
          // is nothing here to set. Width stays live and does the job people
          // reach for this slider to do: fewer columns is a bigger block.
          lockedHint={aspect ? "set by the aspect" : undefined}
          onChange={(framePadding) => onFrameChange({ framePadding })}
        />
        <Slider
          label="Shadow"
          value={frame.shadowStrength}
          min={0}
          max={100}
          suffix="%"
          onChange={(shadowStrength) => onFrameChange({ shadowStrength })}
        />
      </section>

    </aside>
  );
}
