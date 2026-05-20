import type { CellMap, Document, PaletteColor } from 'shared/types';
import { DEFAULT_PALETTE } from './palette';
import { cellKey, parseCellKey } from './coords';

export function emptyDocument(
  cols = 14,
  rows = 15,
  title = 'Untitled',
): Document {
  return {
    version: 1,
    title,
    cols,
    rows,
    palette: DEFAULT_PALETTE.map(c => ({ ...c })),
    cells: {},
  };
}

export function setCell(
  doc: Document,
  col: number,
  row: number,
  paletteIdx: number | null,
): Document {
  const key = cellKey(col, row);
  const next: CellMap = { ...doc.cells };
  if (paletteIdx === null) delete next[key];
  else next[key] = paletteIdx;
  return { ...doc, cells: next };
}

export function setCells(
  doc: Document,
  changes: Array<{ col: number; row: number; idx: number | null }>,
): Document {
  if (changes.length === 0) return doc;
  const next: CellMap = { ...doc.cells };
  for (const { col, row, idx } of changes) {
    const key = cellKey(col, row);
    if (idx === null) delete next[key];
    else next[key] = idx;
  }
  return { ...doc, cells: next };
}

export function getCell(doc: Document, col: number, row: number): number | null {
  const v = doc.cells[cellKey(col, row)];
  return v === undefined ? null : v;
}

export function resize(doc: Document, cols: number, rows: number): Document {
  if (cols === doc.cols && rows === doc.rows) return doc;
  const next: CellMap = {};
  for (const key of Object.keys(doc.cells)) {
    const { col, row } = parseCellKey(key);
    if (col < cols && row < rows) next[key] = doc.cells[key];
  }
  return { ...doc, cols, rows, cells: next };
}

export function setPaletteColor(
  doc: Document,
  idx: number,
  color: PaletteColor,
): Document {
  const palette = doc.palette.slice();
  palette[idx] = color;
  return { ...doc, palette };
}

export function appendPaletteColor(
  doc: Document,
  color: PaletteColor,
): Document {
  return { ...doc, palette: [...doc.palette, color] };
}

export function removePaletteColor(doc: Document, idx: number): Document {
  if (doc.palette.length <= 1) return doc;
  const palette = doc.palette.filter((_, i) => i !== idx);
  const cells: CellMap = {};
  for (const k of Object.keys(doc.cells)) {
    const v = doc.cells[k];
    if (v === idx) continue;
    cells[k] = v > idx ? v - 1 : v;
  }
  return { ...doc, palette, cells };
}

/**
 * 4-connected flood fill. Returns the list of changed cells (without
 * mutating `doc`) so the caller can wrap them in a single undo entry.
 */
export function floodFillChanges(
  doc: Document,
  startCol: number,
  startRow: number,
  targetIdx: number,
): Array<{ col: number; row: number; idx: number | null }> {
  const startVal = getCell(doc, startCol, startRow);
  if (startVal === targetIdx) return [];
  const out: Array<{ col: number; row: number; idx: number | null }> = [];
  const visited = new Set<string>();
  const queue: Array<[number, number]> = [[startCol, startRow]];
  while (queue.length) {
    const [c, r] = queue.pop()!;
    if (c < 0 || r < 0 || c >= doc.cols || r >= doc.rows) continue;
    const k = cellKey(c, r);
    if (visited.has(k)) continue;
    visited.add(k);
    if (getCell(doc, c, r) !== startVal) continue;
    out.push({ col: c, row: r, idx: targetIdx });
    queue.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]);
  }
  return out;
}

/** Build legend rows for the printed worksheet. */
export function buildLegend(doc: Document): Array<{
  idx: number;
  color: PaletteColor;
  cells: string[];
}> {
  const byIdx = new Map<number, Array<[number, number]>>();
  for (const k of Object.keys(doc.cells)) {
    const v = doc.cells[k];
    const { col, row } = parseCellKey(k);
    if (!byIdx.has(v)) byIdx.set(v, []);
    byIdx.get(v)!.push([col, row]);
  }
  return Array.from(byIdx.entries())
    .sort(([a], [b]) => a - b)
    .map(([idx, list]) => ({
      idx,
      color: doc.palette[idx],
      cells: list
        .sort(([ac, ar], [bc, br]) => (ar - br) || (ac - bc))
        .map(([c, r]) => {
          // imported here to avoid circular
          const ALPHA = (i: number) => {
            let n = i, s = '';
            do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
            return s;
          };
          return ALPHA(c) + (r + 1);
        }),
    }));
}
