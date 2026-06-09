import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import type { Document } from 'shared/types';
import { buildLegend } from '~/model/document';
import { paintPuzzle } from '~/render/paintPuzzle';
import { friendlyName } from '~/model/friendly-names';
import { useDrawing } from '~/state/drawingsStore';
import './Print.css';

type Mode = 'combined' | 'split';
const MIN_GRID_FRAC = 0.75;
const HYSTERESIS_PX = 24;

export function Print() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const wantsPdf = params.get('pdf') === '1';
  const { data, status } = useDrawing(id);
  const doc = data?.doc;

  // 'combined' = grid + legend on one page; 'split' = grid alone on page 1,
  // legend on page 2+. The decision is data-driven: see useLayoutEffect below.
  const [mode, setMode] = useState<Mode>('split');
  const firstPageRef = useRef<HTMLElement | null>(null);
  const legendRef = useRef<HTMLDivElement | null>(null);
  const footnoteRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    document.title = doc ? `${doc.title} — Print` : 'Print';
  }, [doc]);

  useLayoutEffect(() => {
    if (!doc) return;

    const decide = () => {
      const page = firstPageRef.current;
      const legend = legendRef.current;
      if (!page || !legend) return;

      const cs = getComputedStyle(page);
      const padTop = parseFloat(cs.paddingTop) || 0;
      const padBottom = parseFloat(cs.paddingBottom) || 0;
      const gap = parseFloat(cs.rowGap) || parseFloat(cs.gap) || 0;

      const contentH = page.clientHeight - padTop - padBottom;
      const need = legend.offsetHeight + (footnoteRef.current?.offsetHeight ?? 0) + gap;
      const budget = contentH * (1 - MIN_GRID_FRAC);

      setMode((prev) => {
        // Hysteresis around the threshold prevents flicker when `need` sits
        // within a few pixels of `budget` (subpixel rounding, font reflow).
        const fits =
          prev === 'combined' ? need <= budget + HYSTERESIS_PX : need <= budget - HYSTERESIS_PX;
        const next: Mode = fits ? 'combined' : 'split';
        return prev === next ? prev : next;
      });
    };

    decide();

    const ro = new ResizeObserver(decide);
    if (firstPageRef.current) ro.observe(firstPageRef.current);
    if (legendRef.current) ro.observe(legendRef.current);

    window.addEventListener('beforeprint', decide);
    window.addEventListener('afterprint', decide);
    return () => {
      ro.disconnect();
      window.removeEventListener('beforeprint', decide);
      window.removeEventListener('afterprint', decide);
    };
    // `mode` is in deps so refs re-attach when the DOM structure flips.
  }, [doc, mode]);

  if (status === 'loading') {
    return (
      <div className="print-shell-error">
        <h2>Loading…</h2>
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="print-shell-error">
        <h2>Drawing not found.</h2>
        <Link to="/" className="btn btn-primary">Back to gallery</Link>
      </div>
    );
  }

  const footnote = (
    <p ref={footnoteRef} className="print-footnote">
      Color the cells listed for each color, then admire your work. ·
      Grid Coloring Book
    </p>
  );

  return (
    <div className="print-shell">
      <PrintToolbar wantsPdf={wantsPdf} />
      <div className="print-root" id="print-root">
        {mode === 'combined' ? (
          <section
            ref={firstPageRef}
            className="print-page print-page-combined"
            aria-label="Worksheet"
          >
            <PuzzleGrid doc={doc} />
            <div ref={legendRef}>
              <Legend doc={doc} />
            </div>
            {footnote}
          </section>
        ) : (
          <>
            <section
              ref={firstPageRef}
              className="print-page print-page-grid"
              aria-label="Puzzle grid"
            >
              <PuzzleGrid doc={doc} />
            </section>
            <section className="print-page print-page-legend" aria-label="Color codes">
              <div ref={legendRef}>
                <Legend doc={doc} />
              </div>
              {footnote}
            </section>
          </>
        )}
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
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const paint = () => {
      const availW = wrap.clientWidth;
      const availH = wrap.clientHeight;
      if (availW <= 0 || availH <= 0) return;

      // First pass: assume a small gutter so cellSize is not under-estimated.
      // Then size the gutter from the resulting cellSize, and recompute.
      const fit = (gutter: number) => Math.floor(Math.min(
        (availW - gutter * 2) / doc.cols,
        (availH - gutter * 2) / doc.rows,
      ));
      let cellSize = fit(20);
      let gutter = Math.min(36, Math.max(20, Math.round(cellSize * 0.5)));
      cellSize = fit(gutter);
      if (cellSize < 8) cellSize = 8;

      const cw = doc.cols * cellSize + gutter * 2;
      const ch = doc.rows * cellSize + gutter * 2;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(cw * dpr);
      canvas.height = Math.floor(ch * dpr);
      canvas.style.width = `${cw}px`;
      canvas.style.height = `${ch}px`;
      const ctx = canvas.getContext('2d')!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintPuzzle(ctx, doc, { cellSize, gutter, ink: '#000000', paper: '#ffffff' });
    };

    paint();
    const ro = new ResizeObserver(paint);
    ro.observe(wrap);
    window.addEventListener('beforeprint', paint);
    window.addEventListener('afterprint', paint);
    return () => {
      ro.disconnect();
      window.removeEventListener('beforeprint', paint);
      window.removeEventListener('afterprint', paint);
    };
  }, [doc]);

  return (
    <div ref={wrapRef} className="print-grid-wrap">
      <canvas ref={canvasRef} className="print-grid" />
    </div>
  );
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
