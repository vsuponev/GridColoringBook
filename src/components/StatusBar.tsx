import { cellLabel } from '~/model/coords';
import './StatusBar.css';

type Props = {
  hover: { col: number; row: number } | null;
  title: string;
  cols: number;
  rows: number;
  toolHint?: string;
};

export function StatusBar({ hover, title, cols, rows, toolHint }: Props) {
  return (
    <footer className="statusbar" role="status" aria-live="polite">
      <div className="status-cell">
        <span className="eyebrow">Cell</span>
        <span className="mono">{hover ? cellLabel(hover.col, hover.row) : '—'}</span>
      </div>
      <div className="status-divider" aria-hidden />
      <div className="status-cell">
        <span className="eyebrow">Drawing</span>
        <span className="status-title">{title}</span>
      </div>
      <div className="status-divider" aria-hidden />
      <div className="status-cell">
        <span className="eyebrow">Size</span>
        <span className="mono">{cols} × {rows}</span>
      </div>
      {toolHint && (
        <>
          <div className="status-divider" aria-hidden />
          <div className="status-cell">
            <span className="eyebrow">Hint</span>
            <span>{toolHint}</span>
          </div>
        </>
      )}
    </footer>
  );
}
