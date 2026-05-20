import { useState } from 'react';
import type { PaletteColor } from 'shared/types';
import { Dialog } from './Dialog';

type Props = {
  initial?: PaletteColor;
  mode: 'add' | 'edit';
  onSave: (color: PaletteColor) => void;
  onRemove?: () => void;
  onClose: () => void;
};

export function ColorEditDialog({ initial, mode, onSave, onRemove, onClose }: Props) {
  const [name, setName] = useState(initial?.name ?? 'new color');
  const [rgb, setRgb] = useState(initial?.rgb ?? '#cccccc');

  return (
    <Dialog title={mode === 'add' ? 'Add color' : 'Edit color'} onClose={onClose}>
      <div className="dialog-body">
        <div className="color-edit-row">
          <input
            type="color"
            value={rgb}
            onChange={e => setRgb(e.target.value)}
            aria-label="Color picker"
          />
          <div className="field" style={{ flex: 1, marginBottom: 0 }}>
            <label htmlFor="color-name">Name (for the printed legend)</label>
            <input
              id="color-name"
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              autoFocus
            />
          </div>
        </div>
      </div>
      <div className="dialog-actions" style={{ justifyContent: 'space-between' }}>
        {mode === 'edit' && onRemove ? (
          <button type="button" className="btn btn-ghost danger" onClick={onRemove}>
            Remove
          </button>
        ) : <span />}
        <div style={{ display: 'flex', gap: 'var(--space-3)' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onSave({ name: name.trim() || 'color', rgb })}
          >
            Save
          </button>
        </div>
      </div>
    </Dialog>
  );
}
