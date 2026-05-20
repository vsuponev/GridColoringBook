import { useEffect, useLayoutEffect, useRef } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import type { Document } from 'shared/types';
import { buildLegend } from '~/model/document';
import { paintPuzzle } from '~/render/paintPuzzle';
import { friendlyName } from '~/model/friendly-names';
import { getDrawing } from '~/state/store';
import './Print.css';

export function Print() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const wantsPdf = params.get('pdf') === '1';
  const doc = getDrawing(id)?.doc;

  useEffect(() => {
    document.title = doc ? `${doc.title} — Print` : 'Print';
  }, [doc]);

  if (!doc) {
    return (
      <div className="print-shell-error">
        <h2>Drawing not found.</h2>
        <Link to="/" className="btn btn-primary">Back to gallery</Link>
      </div>
    );
  }

  return (
    <div className="print-shell">
      <PrintToolbar wantsPdf={wantsPdf} />
      <div className="print-root" id="print-root">
        <h1 className="print-title">{doc.title}</h1>
        <PuzzleGrid doc={doc} />
        <Legend doc={doc} />
        <p className="print-footnote">
          Color the cells listed for each color, then admire your work. ·
          Grid Coloring Book
        </p>
      </div>
    </div>
  );
}

function PrintToolbar({ wantsPdf }: { wantsPdf: boolean }) {
  return (
    <div className="print-toolbar no-print">
      <Link to=".." relative="path" className="btn btn-ghost">
        <span aria-hidden>←</span>
        <span>Back</span>
      </Link>
      <div className="print-toolbar-spacer" />
      <span className="eyebrow">Worksheet preview</span>
      <button type="button" className="btn btn-primary" onClick={() => window.print()}>
        {wantsPdf ? 'Save as PDF' : 'Print'}
      </button>
    </div>
  );
}

function PuzzleGrid({ doc }: { doc: Document }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cellSize = 28;
    const gutter = 22;
    const W = doc.cols * cellSize + gutter + 12;
    const H = doc.rows * cellSize + gutter + 12;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintPuzzle(ctx, doc, {
      cellSize,
      gutter,
      ink: '#000000',
      paper: '#ffffff',
    });
  }, [doc]);

  return <canvas ref={canvasRef} className="print-grid" />;
}

function Legend({ doc }: { doc: Document }) {
  const rows = buildLegend(doc);
  return (
    <div className="print-legend">
      {rows.map((row) => (
        <div className="legend-row" key={row.idx}>
          <span
            className="legend-swatch"
            style={{ background: row.color.rgb }}
            aria-hidden
          />
          <span className="legend-label">{friendlyName(row.color.name)}</span>
          <span className="legend-coords">— {row.cells.join(', ')}</span>
        </div>
      ))}
    </div>
  );
}
