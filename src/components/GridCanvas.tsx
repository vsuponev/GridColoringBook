import { useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react';
import type { Document } from 'shared/types';
import { paintEditor } from '~/render/paintEditor';
import './GridCanvas.css';

type Tool = 'paint' | 'erase' | 'bucket' | 'eyedropper';

type Props = {
  doc: Document;
  tool: Tool;
  activeIdx: number;
  onApply: (changes: Array<{ col: number; row: number; idx: number | null }>) => void;
  onPickColor: (paletteIdx: number) => void;
  onBucketFill: (col: number, row: number) => void;
  onHoverChange?: (cell: { col: number; row: number } | null) => void;
  /** Notifies parent that a continuous stroke just ended (for undo grouping). */
  onStrokeEnd?: () => void;
  /** Notifies parent that a stroke just began (so it can mark an undo boundary). */
  onStrokeStart?: () => void;
};

function readToken(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/** Capture is best-effort: it can throw if the pointer is no longer active. */
function capturePointer(target: EventTarget | null, pointerId: number): void {
  try {
    (target as HTMLElement | null)?.setPointerCapture?.(pointerId);
  } catch {
    /* pointer already released — safe to ignore */
  }
}

const GUTTER = 28;
const MIN_CELL = 28;
const MAX_CELL = 56;
/** Breathing room past the grid so the last row/column isn't flush to the canvas edge. */
const MARGIN = 12;

export function GridCanvas(props: Props) {
  const { doc, tool, activeIdx, onApply, onPickColor, onBucketFill, onHoverChange, onStrokeStart, onStrokeEnd } = props;
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Viewport = the scroll container's content box (drives cell sizing + minimum canvas size).
  const [viewport, setViewport] = useState({ w: 800, h: 600 });
  const [hover, setHover] = useState<{ col: number; row: number } | null>(null);
  const [forceErase, setForceErase] = useState(false);
  const longPressRef = useRef<{ timer: number | null; x: number; y: number }>({
    timer: null, x: 0, y: 0,
  });
  const strokeActiveRef = useRef(false);
  const lastCellRef = useRef<{ col: number; row: number } | null>(null);

  // Active touch pointers (used to detect + track two-finger pan).
  const touchPointsRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  // Current pan gesture, if any.
  const panRef = useRef<{ mode: 'touch' | 'mouse' | null; lastX: number; lastY: number }>({
    mode: null, lastX: 0, lastY: 0,
  });

  // Cell size: scale up to fill the viewport, but never below MIN_CELL — below that
  // the grid simply grows past the viewport and the wrap scrolls.
  const cellSize = (() => {
    const availW = Math.max(60, viewport.w - GUTTER - MARGIN);
    const availH = Math.max(60, viewport.h - GUTTER - MARGIN);
    const fit = Math.floor(Math.min(availW / doc.cols, availH / doc.rows));
    return Math.max(MIN_CELL, Math.min(MAX_CELL, fit));
  })();

  const gridW = doc.cols * cellSize;
  const gridH = doc.rows * cellSize;
  // Canvas is the larger of the viewport and the grid's intrinsic content size.
  // When the grid is bigger than the viewport the canvas overflows the wrap,
  // which (overflow: auto) turns into native scrollbars.
  const canvasW = Math.max(viewport.w, GUTTER + gridW + MARGIN);
  const canvasH = Math.max(viewport.h, GUTTER + gridH + MARGIN);

  // Sync canvas pixel size to CSS size + DPR
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(canvasW * dpr));
    canvas.height = Math.max(1, Math.floor(canvasH * dpr));
    canvas.style.width = `${canvasW}px`;
    canvas.style.height = `${canvasH}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    paintEditor(ctx, doc, {
      viewW: canvasW,
      viewH: canvasH,
      cellSize,
      gutter: GUTTER,
      inkColor:        readToken('--ink',        '#2A1F12'),
      inkSoftColor:    readToken('--ink-soft',   '#7A6E5B'),
      inkFaintColor:   readToken('--ink-faint',  '#C4B89F'),
      inkGhostColor:   readToken('--ink-ghost',  '#E6DCC4'),
      workspaceColor:  readToken('--workspace',  '#FAF4E4'),
      checkerColor:    readToken('--workspace-checker', 'rgba(42,31,18,0.035)'),
      hover,
      ringOuter:       readToken('--ring-outer', '#2A1F12'),
      ringInner:       readToken('--ring-inner', '#F5EDDC'),
    });
  }, [doc, hover, cellSize, canvasW, canvasH]);

  // ResizeObserver — tracks the wrap's content box.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(entries => {
      const cr = entries[0].contentRect;
      setViewport({ w: Math.floor(cr.width), h: Math.floor(cr.height) });
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  const hitTest = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left - GUTTER;
    const py = clientY - rect.top - GUTTER;
    const col = Math.floor(px / cellSize);
    const row = Math.floor(py / cellSize);
    if (col < 0 || row < 0 || col >= doc.cols || row >= doc.rows) return null;
    return { col, row };
  }, [cellSize, doc.cols, doc.rows]);

  const updateHover = useCallback((cell: { col: number; row: number } | null) => {
    setHover(cell);
    onHoverChange?.(cell);
  }, [onHoverChange]);

  const applyToCell = useCallback(
    (cell: { col: number; row: number }, overrideErase?: boolean) => {
      const key = `${cell.col},${cell.row}`;
      const erasing = (overrideErase ?? forceErase) || tool === 'erase';
      const target: number | null = erasing ? null : activeIdx;
      const current = doc.cells[key];
      if ((target === null && current === undefined) || current === target) return;
      onApply([{ col: cell.col, row: cell.row, idx: target }]);
    },
    [forceErase, tool, activeIdx, doc.cells, onApply],
  );

  // --- Panning ---------------------------------------------------------------

  const touchCentroid = () => {
    let sx = 0, sy = 0, n = 0;
    for (const p of touchPointsRef.current.values()) { sx += p.x; sy += p.y; n++; }
    return n ? { x: sx / n, y: sy / n } : null;
  };

  /** Grab-and-drag: content follows the gesture, so we scroll opposite the delta. */
  const panBy = (dx: number, dy: number) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    wrap.scrollLeft -= dx;
    wrap.scrollTop -= dy;
  };

  // --- Stroke lifecycle ------------------------------------------------------

  const endStroke = () => {
    if (longPressRef.current.timer != null) {
      window.clearTimeout(longPressRef.current.timer);
      longPressRef.current.timer = null;
    }
    if (strokeActiveRef.current) {
      strokeActiveRef.current = false;
      onStrokeEnd?.();
    }
    lastCellRef.current = null;
    setForceErase(false);
  };

  const handlePointerDown: React.PointerEventHandler<HTMLCanvasElement> = (e) => {
    if (e.pointerType === 'touch') {
      touchPointsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Middle-mouse drag → pan.
    if (e.pointerType !== 'touch' && e.button === 1) {
      e.preventDefault();
      capturePointer(e.target, e.pointerId);
      panRef.current = { mode: 'mouse', lastX: e.clientX, lastY: e.clientY };
      endStroke();
      updateHover(null);
      return;
    }

    // Second finger down → switch from painting to two-finger pan.
    if (e.pointerType === 'touch' && touchPointsRef.current.size >= 2) {
      capturePointer(e.target, e.pointerId);
      const c = touchCentroid();
      if (c) panRef.current = { mode: 'touch', lastX: c.x, lastY: c.y };
      endStroke();
      updateHover(null);
      return;
    }

    if (!e.isPrimary) return;
    const cell = hitTest(e.clientX, e.clientY);
    if (!cell) return;
    capturePointer(e.target, e.pointerId);

    const isRightClick = e.button === 2;
    setForceErase(isRightClick);

    if (e.pointerType === 'touch') {
      longPressRef.current.x = e.clientX;
      longPressRef.current.y = e.clientY;
      if (longPressRef.current.timer != null) window.clearTimeout(longPressRef.current.timer);
      longPressRef.current.timer = window.setTimeout(() => setForceErase(true), 300);
    }

    if (tool === 'bucket') {
      onStrokeStart?.();
      onBucketFill(cell.col, cell.row);
      onStrokeEnd?.();
      return;
    }
    if (tool === 'eyedropper') {
      const key = `${cell.col},${cell.row}`;
      const idx = doc.cells[key];
      if (idx !== undefined) onPickColor(idx);
      return;
    }

    onStrokeStart?.();
    strokeActiveRef.current = true;
    lastCellRef.current = cell;
    applyToCell(cell, isRightClick);
  };

  const handlePointerMove: React.PointerEventHandler<HTMLCanvasElement> = (e) => {
    if (e.pointerType === 'touch' && touchPointsRef.current.has(e.pointerId)) {
      touchPointsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (panRef.current.mode === 'touch') {
      const c = touchCentroid();
      if (c) {
        panBy(c.x - panRef.current.lastX, c.y - panRef.current.lastY);
        panRef.current.lastX = c.x;
        panRef.current.lastY = c.y;
      }
      return;
    }
    if (panRef.current.mode === 'mouse') {
      panBy(e.clientX - panRef.current.lastX, e.clientY - panRef.current.lastY);
      panRef.current.lastX = e.clientX;
      panRef.current.lastY = e.clientY;
      return;
    }

    const cell = hitTest(e.clientX, e.clientY);
    updateHover(cell);
    if (!strokeActiveRef.current || !cell) return;

    if (e.pointerType === 'touch') {
      const dx = e.clientX - longPressRef.current.x;
      const dy = e.clientY - longPressRef.current.y;
      if (Math.hypot(dx, dy) > 8 && longPressRef.current.timer != null) {
        window.clearTimeout(longPressRef.current.timer);
        longPressRef.current.timer = null;
      }
    }

    const last = lastCellRef.current;
    if (last && (last.col !== cell.col || last.row !== cell.row)) {
      const cells = lineCells(last, cell);
      for (const c of cells) applyToCell(c);
    } else if (!last) {
      applyToCell(cell);
    }
    lastCellRef.current = cell;
  };

  const handlePointerUp: React.PointerEventHandler<HTMLCanvasElement> = (e) => {
    if (e.pointerType === 'touch') touchPointsRef.current.delete(e.pointerId);

    if (panRef.current.mode === 'mouse') {
      panRef.current.mode = null;
      return;
    }
    if (panRef.current.mode === 'touch') {
      if (touchPointsRef.current.size < 2) {
        panRef.current.mode = null;
      } else {
        // A finger lifted but two remain — re-anchor to avoid a jump.
        const c = touchCentroid();
        if (c) { panRef.current.lastX = c.x; panRef.current.lastY = c.y; }
      }
      return;
    }

    endStroke();
  };

  const handlePointerLeave: React.PointerEventHandler<HTMLCanvasElement> = () => {
    updateHover(null);
  };

  return (
    <div className="grid-wrap" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className={`grid-canvas tool-${tool}${forceErase ? ' is-erasing' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
        onContextMenu={(e) => e.preventDefault()}
      />
    </div>
  );
}

function lineCells(a: { col: number; row: number }, b: { col: number; row: number }) {
  const cells: Array<{ col: number; row: number }> = [];
  let x0 = a.col, y0 = a.row;
  const x1 = b.col, y1 = b.row;
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  while (true) {
    cells.push({ col: x0, row: y0 });
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x0 += sx; }
    if (e2 < dx) { err += dx; y0 += sy; }
  }
  return cells;
}
