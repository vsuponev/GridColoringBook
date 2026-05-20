import { useEffect, useMemo, useState } from 'react';
import type { PaletteColor } from 'shared/types';
import { Dialog } from './Dialog';
import './ColorEditDialog.css';

type Props = {
  initial?: PaletteColor;
  mode: 'add' | 'edit';
  onSave: (color: PaletteColor) => void;
  onRemove?: () => void;
  onClose: () => void;
};

/**
 * Static fallback set used only when the current color is degenerate
 * (gray / near-black / near-white) — every hue rotation collapses to the
 * same dull result, so dynamic harmonies are useless. These twelve curated
 * earth/botanical/cool/berry shades give the user starter ideas.
 */
const CURATED_FALLBACK = [
  '#A56B3D', '#C97B58', '#D89C7F', '#E6C089',
  '#C9B27A', '#9CA56A', '#7AAE8A', '#5B7B83',
  '#345C7A', '#3D2B5F', '#7A3B5C', '#E4D6B7',
];

type Pick = { hex: string; label: string };

/**
 * Twelve picks dynamically generated from the current mix. They form a
 * "story" reading left→right: monochrome variants (closest to current) →
 * saturation modulations → analogous neighbors → complementary family.
 * Click any pick to step into that color; the row then regenerates around
 * the new center, making this a navigable map of color space.
 */
function generatePicks(h: number, s: number, l: number): Pick[] {
  // Degenerate cases: harmonies of gray/black/white are all identical.
  if (s < 8 || l < 8 || l > 92) {
    return CURATED_FALLBACK.map((hex) => ({ hex, label: hex.toUpperCase() }));
  }
  const wrapH = (x: number) => ((x % 360) + 360) % 360;
  const clampL = (v: number) => Math.max(10, Math.min(90, v));
  const clampS = (v: number) => Math.max(8, Math.min(98, v));
  const make = (h2: number, s2: number, l2: number, label: string): Pick => ({
    hex: hslToHex(wrapH(h2), clampS(s2), clampL(l2)),
    label,
  });
  return [
    make(h, s, l - 30, 'Deepest shade'),
    make(h, s, l - 15, 'Shade'),
    make(h, s, l + 15, 'Tint'),
    make(h, s, l + 30, 'Pale tint'),
    make(h, s * 0.35, l, 'Muted'),
    make(h, Math.max(s + 15, 92), l, 'Vivid'),
    make(h - 30, s, l, 'Analogous (warm)'),
    make(h + 30, s, l, 'Analogous (cool)'),
    make(h + 150, s, l, 'Split-complement (warm)'),
    make(h + 180, s, l, 'Complement'),
    make(h + 210, s, l, 'Split-complement (cool)'),
    make(h + 120, s, l, 'Triadic'),
  ];
}

const DEFAULT_HSL = { h: 22, s: 50, l: 45 };

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const h = hex.startsWith('#') ? hex.slice(1) : hex;
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let H = 0;
  let S = 0;
  const L = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    S = L > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) H = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) H = (b - r) / d + 2;
    else H = (r - g) / d + 4;
    H *= 60;
  }
  return { h: Math.round(H), s: Math.round(S * 100), l: Math.round(L * 100) };
}

function hslToHex(h: number, s: number, l: number): string {
  const sN = s / 100;
  const lN = l / 100;
  const c = (1 - Math.abs(2 * lN - 1)) * sN;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hp < 1) { r1 = c; g1 = x; }
  else if (hp < 2) { r1 = x; g1 = c; }
  else if (hp < 3) { g1 = c; b1 = x; }
  else if (hp < 4) { g1 = x; b1 = c; }
  else if (hp < 5) { r1 = x; b1 = c; }
  else { r1 = c; b1 = x; }
  const m = lN - c / 2;
  const toHex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r1)}${toHex(g1)}${toHex(b1)}`;
}

function normalizeHex(raw: string): string | null {
  const s = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(s)) return `#${s.toLowerCase()}`;
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s.split('').map((c) => c + c).join('').toLowerCase()}`;
  }
  return null;
}

export function ColorEditDialog({ initial, mode, onSave, onRemove, onClose }: Props) {
  const [name, setName] = useState(initial?.name ?? 'new color');
  const originalHex = initial?.rgb?.toLowerCase() ?? null;

  const [hsl, setHsl] = useState(() =>
    initial?.rgb ? hexToHsl(initial.rgb) : DEFAULT_HSL,
  );
  const hex = useMemo(() => hslToHex(hsl.h, hsl.s, hsl.l), [hsl]);

  const [hexInput, setHexInput] = useState(hex);
  // Sync the hex text field when sliders move, but only if the field doesn't
  // already represent this hex (so user typing isn't clobbered).
  useEffect(() => {
    if (normalizeHex(hexInput) !== hex) setHexInput(hex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hex]);

  const trackHue = useMemo(() => {
    const stops = [0, 60, 120, 180, 240, 300, 360]
      .map((h) => `hsl(${h} ${hsl.s}% ${Math.max(20, Math.min(80, hsl.l))}%)`)
      .join(', ');
    return `linear-gradient(to right, ${stops})`;
  }, [hsl.s, hsl.l]);

  const trackSat = useMemo(
    () =>
      `linear-gradient(to right, hsl(${hsl.h} 0% ${hsl.l}%), hsl(${hsl.h} 100% ${hsl.l}%))`,
    [hsl.h, hsl.l],
  );

  const trackLit = useMemo(
    () =>
      `linear-gradient(to right, #000, hsl(${hsl.h} ${hsl.s}% 50%), #fff)`,
    [hsl.h, hsl.s],
  );

  const onHexChange = (v: string) => {
    setHexInput(v);
    const norm = normalizeHex(v);
    if (norm) setHsl(hexToHsl(norm));
  };

  const onPickPreset = (preset: string) => {
    setHsl(hexToHsl(preset));
  };

  const picks = useMemo(() => generatePicks(hsl.h, hsl.s, hsl.l), [hsl]);

  return (
    <Dialog title={mode === 'add' ? 'Mix a color' : 'Edit color'} onClose={onClose}>
      <div className="cpicker" style={{ '--current': hex } as React.CSSProperties}>
        <div className="cpicker-stage">
          <div className="cpicker-blob" aria-hidden>
            {originalHex && originalHex !== hex && (
              <span
                className="cpicker-before"
                style={{ background: originalHex }}
                title={`was ${originalHex}`}
              />
            )}
          </div>
          <input
            className="cpicker-hex"
            type="text"
            value={hexInput}
            onChange={(e) => onHexChange(e.target.value)}
            onBlur={() => setHexInput(hex)}
            aria-label="Hex code"
            spellCheck={false}
            maxLength={7}
          />
        </div>

        <div className="cpicker-field">
          <label htmlFor="cpicker-name" className="cpicker-eyebrow">
            Name (printed in the legend)
          </label>
          <input
            id="cpicker-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            spellCheck={false}
          />
          <p className="cpicker-tip">
            Slide each strip to taste — Hue picks the family, Saturation how vivid, Lightness how
            pale or deep.
          </p>
        </div>

        <div className="cpicker-tray">
          <Slider
            label="Hue"
            value={hsl.h}
            min={0}
            max={360}
            unit="°"
            track={trackHue}
            onChange={(h) => setHsl((s) => ({ ...s, h }))}
          />
          <Slider
            label="Saturation"
            value={hsl.s}
            min={0}
            max={100}
            unit="%"
            track={trackSat}
            onChange={(s) => setHsl((p) => ({ ...p, s }))}
          />
          <Slider
            label="Lightness"
            value={hsl.l}
            min={0}
            max={100}
            unit="%"
            track={trackLit}
            onChange={(l) => setHsl((p) => ({ ...p, l }))}
          />
        </div>

        <div className="cpicker-picks">
          <div className="cpicker-eyebrow">Quick mixes — harmonies of your color</div>
          <div className="cpicker-pick-row">
            {picks.map((p, i) => {
              const isActive = p.hex.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={i}
                  type="button"
                  className={`cpicker-pick${isActive ? ' is-active' : ''}`}
                  style={{ background: p.hex }}
                  onClick={() => onPickPreset(p.hex)}
                  aria-label={`${p.label} — ${p.hex.toUpperCase()}`}
                  title={`${p.label}  ·  ${p.hex.toUpperCase()}`}
                  aria-pressed={isActive}
                />
              );
            })}
          </div>
        </div>
      </div>

      <div className="dialog-actions" style={{ justifyContent: 'space-between' }}>
        {mode === 'edit' && onRemove ? (
          <button type="button" className="btn btn-ghost danger" onClick={onRemove}>
            Remove
          </button>
        ) : (
          <span />
        )}
        <div style={{ display: 'flex', gap: 'var(--space-3)' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onSave({ name: name.trim() || 'color', rgb: hex })}
          >
            Save
          </button>
        </div>
      </div>
    </Dialog>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  unit,
  track,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  track: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="cslider">
      <div className="cslider-label">{label}</div>
      <input
        type="range"
        className="cslider-input"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value, 10))}
        style={{ '--track': track } as React.CSSProperties}
        aria-label={label}
      />
      <div className="cslider-value">
        {value}
        <span className="cslider-unit">{unit}</span>
      </div>
    </div>
  );
}

