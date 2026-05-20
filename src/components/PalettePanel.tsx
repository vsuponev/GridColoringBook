import type { PaletteColor } from 'shared/types';
import { friendlyName } from '~/model/friendly-names';
import './PalettePanel.css';

type Props = {
  palette: PaletteColor[];
  activeIdx: number;
  onPick: (idx: number) => void;
  onEdit: (idx: number) => void;
  onAdd: () => void;
};

export function PalettePanel({ palette, activeIdx, onPick, onEdit, onAdd }: Props) {
  const active = palette[activeIdx];
  return (
    <aside className="palette" aria-label="Color palette">
      <div className="palette-header">
        <span className="eyebrow">Palette</span>
      </div>

      <div className="palette-grid" role="radiogroup" aria-label="Colors">
        {palette.map((c, i) => {
          const isActive = i === activeIdx;
          const label = friendlyName(c.name);
          return (
            <button
              key={`${c.name}-${i}`}
              type="button"
              role="radio"
              aria-checked={isActive}
              aria-label={label}
              title={`${label}  ·  click to use  ·  double-click to edit`}
              className={`swatch${isActive ? ' is-active' : ''}`}
              style={{ '--swatch': c.rgb } as React.CSSProperties}
              onClick={() => onPick(i)}
              onDoubleClick={() => onEdit(i)}
            >
              <span className="swatch-fill" aria-hidden />
              {c.rgb.toLowerCase() === '#ffffff' && (
                <span className="swatch-stroke" aria-hidden />
              )}
            </button>
          );
        })}
        <button
          type="button"
          className="swatch swatch-add"
          aria-label="Add color"
          title="Add color"
          onClick={onAdd}
        >
          <span aria-hidden>+</span>
        </button>
      </div>

      <div className="palette-active">
        <div className="active-swatch" style={{ background: active?.rgb }} aria-hidden />
        <div className="active-meta">
          <span className="active-eyebrow">Selected</span>
          <span className="active-name">{active ? friendlyName(active.name) : '—'}</span>
        </div>
      </div>
    </aside>
  );
}
