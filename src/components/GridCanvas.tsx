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

const GUTTER = 28;
const MIN_CELL = 28;
const MAX_CELL = 56;

export function GridCanvas(props: Props) {
  const { doc, tool, activeIdx, onApply, onPickColor, onBucketFill, onHoverChange, onStrokeStart, onStrokeEnd } = props;
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [hover, setHover] = useState<{ col: number; row: number } | null>(null);
  const [forceErase, setForceErase] = useState(false);
  const longPressRef = useRef<{ timer: number | null; x: number; y: number }>({
    timer: null, x: 0, y: 0,
  });
  const strokeActiveRef = useRef(false);
  const lastCellRef = useRef<{ col: number; row: number } | null>(null);

  const cellSize = (() => {
    const availW = Math.max(60, size.w - GUTTER - 16);
    const availH = Math.max(60, size.h - GUTTER - 16);
    const fit = Math.floor(Math.min(availW / doc.cols, availH / doc.rows));
    return Math.max(MIN_CELL, Math.min(MAX_CELL, fit));
  })();

  // Sync canvas pixel size to CSS size + DPR
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(size.w * dpr));
    canvas.height = Math.max(1, Math.floor(size.h * dpr));
    canvas.style.width = `${size.w}px`;
    canvas.style.height = `${size.h}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    paintEditor(ctx, doc, {
      viewW: size.w,
      viewH: size.h,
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
  }, [doc, hover, cellSize, size.w, size.h]);

  // ResizeObserver
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(entries => {
      const cr = entries[0].contentRect;
      setSize({ w: Math.floor(cr.width), h: Math.floor(cr.height) });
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

  const handlePointerDown: React.PointerEventHandler<HTMLCanvasElement> = (e) => {
    if (!e.isPrimary) return;
    const cell = hitTest(e.clientX, e.clientY);
    if (!cell) return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);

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
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
        onPointerLeave={handlePointerLeave}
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
