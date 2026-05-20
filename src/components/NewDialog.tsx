import { useState } from 'react';
import { Dialog } from './Dialog';

type Props = {
  onCreate: (cols: number, rows: number, title: string) => void;
  onClose: () => void;
  defaultCols?: number;
  defaultRows?: number;
};

export function NewDialog({ onCreate, onClose, defaultCols = 14, defaultRows = 15 }: Props) {
  const [cols, setCols] = useState(defaultCols);
  const [rows, setRows] = useState(defaultRows);
  const [title, setTitle] = useState('New drawing');

  return (
    <Dialog title="New drawing" onClose={onClose}>
      <p className="dialog-lede">
        Choose a size for your grid. Standard worksheets are around 14 × 15.
      </p>
      <div className="dialog-body">
        <div className="field">
          <label htmlFor="new-title">Title</label>
          <input
            id="new-title"
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            autoFocus
          />
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="new-cols">Columns</label>
            <input
              id="new-cols"
              type="number"
              min={2}
              max={60}
              value={cols}
              onChange={e => setCols(parseInt(e.target.value || '0', 10))}
            />
          </div>
          <div className="field">
            <label htmlFor="new-rows">Rows</label>
            <input
              id="new-rows"
              type="number"
              min={2}
              max={60}
              value={rows}
              onChange={e => setRows(parseInt(e.target.value || '0', 10))}
            />
          </div>
        </div>
      </div>
      <div className="dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onCreate(Math.max(2, cols), Math.max(2, rows), title.trim() || 'Untitled')}
        >
          Create
        </button>
      </div>
    </Dialog>
  );
}
