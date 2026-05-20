import type { Document } from 'shared/types';
import { columnLabel } from '~/model/coords';

/**
 * Paint the BLANK puzzle worksheet (no painted cells, just the grid +
 * column/row headers). Used by the print view, PDF export, and thumbnails.
 */

export type PaintPuzzleOptions = {
  cellSize: number;
  gutter: number;
  ink: string;
  paper: string;
};

export function paintPuzzle(
  ctx: CanvasRenderingContext2D,
  doc: Document,
  opts: PaintPuzzleOptions,
): void {
  const { cellSize, gutter, ink, paper } = opts;
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);

  const gridW = doc.cols * cellSize;
  const gridH = doc.rows * cellSize;

  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  for (let c = 0; c <= doc.cols; c++) {
    const x = Math.round(gutter + c * cellSize) + 0.5;
    ctx.moveTo(x, gutter);
    ctx.lineTo(x, gutter + gridH);
  }
  for (let r = 0; r <= doc.rows; r++) {
    const y = Math.round(gutter + r * cellSize) + 0.5;
    ctx.moveTo(gutter, y);
    ctx.lineTo(gutter + gridW, y);
  }
  ctx.stroke();

  // Heavier outer border
  ctx.lineWidth = 2;
  ctx.strokeRect(gutter + 0.5, gutter + 0.5, gridW, gridH);

  ctx.fillStyle = ink;
  ctx.font = `500 ${Math.max(9, Math.min(13, cellSize * 0.36))}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let c = 0; c < doc.cols; c++) {
    ctx.fillText(
      columnLabel(c),
      gutter + c * cellSize + cellSize / 2,
      gutter / 2,
    );
  }
  ctx.textAlign = 'right';
  for (let r = 0; r < doc.rows; r++) {
    ctx.fillText(
      String(r + 1),
      gutter - 4,
      gutter + r * cellSize + cellSize / 2,
    );
  }
}
