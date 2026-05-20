import { useState } from 'react';
import { Dialog } from './Dialog';

type Props = {
  currentCols: number;
  currentRows: number;
  willDiscardCells: (cols: number, rows: number) => number;
  onResize: (cols: number, rows: number) => void;
  onClose: () => void;
};

export function ResizeDialog({ currentCols, currentRows, willDiscardCells, onResize, onClose }: Props) {
  const [cols, setCols] = useState(currentCols);
  const [rows, setRows] = useState(currentRows);
  const discard = willDiscardCells(cols, rows);

  return (
    <Dialog title="Resize grid" onClose={onClose}>
      <p className="dialog-lede">
        Currently {currentCols} × {currentRows}.
      </p>
      <div className="dialog-body">
        <div className="field-row">
          <div className="field">
            <label htmlFor="r-cols">Columns</label>
            <input id="r-cols" type="number" min={2} max={60} value={cols}
              onChange={e => setCols(parseInt(e.target.value || '0', 10))} autoFocus />
          </div>
          <div className="field">
            <label htmlFor="r-rows">Rows</label>
            <input id="r-rows" type="number" min={2} max={60} value={rows}
              onChange={e => setRows(parseInt(e.target.value || '0', 10))} />
          </div>
        </div>
        {discard > 0 && (
          <div className="warn">
            <span aria-hidden>⚠</span>
            Shrinking will erase {discard} painted cell{discard === 1 ? '' : 's'}.
          </div>
        )}
      </div>
      <div className="dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onResize(Math.max(2, cols), Math.max(2, rows))}
        >
          Resize
        </button>
      </div>
    </Dialog>
  );
}
