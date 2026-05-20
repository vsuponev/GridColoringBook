import type { Document } from 'shared/types';
import { columnLabel } from '~/model/coords';

/**
 * Paint the editor view of a document into an arbitrary
 * CanvasRenderingContext2D. Pure: no DOM access, no React.
 * Same shape as the desktop Renderer::paintEditor.
 *
 * The context is assumed to already be transformed for DPR — `viewW`/`viewH`
 * are CSS-px dimensions, not device pixels.
 */

export type PaintEditorOptions = {
  viewW: number;
  viewH: number;
  cellSize: number;
  /** Gutter for column headers / row labels (CSS px). */
  gutter: number;
  inkColor: string;
  inkSoftColor: string;
  inkFaintColor: string;
  inkGhostColor: string;
  workspaceColor: string;
  checkerColor: string;
  hover?: { col: number; row: number } | null;
  ringOuter?: string;
  ringInner?: string;
  drawHeaders?: boolean;
};

export function paintEditor(
  ctx: CanvasRenderingContext2D,
  doc: Document,
  opts: PaintEditorOptions,
): void {
  const {
    viewW,
    viewH,
    cellSize,
    gutter,
    inkColor,
    inkSoftColor,
    inkFaintColor,
    inkGhostColor,
    workspaceColor,
    checkerColor,
    hover,
    ringOuter,
    ringInner,
    drawHeaders = true,
  } = opts;

  const gx = drawHeaders ? gutter : 0;
  const gy = drawHeaders ? gutter : 0;

  // Workspace background (full canvas)
  ctx.fillStyle = workspaceColor;
  ctx.fillRect(0, 0, viewW, viewH);

  // Subtle checker tint on workspace
  const checkerSize = 16;
  ctx.fillStyle = checkerColor;
  for (let y = 0; y < viewH; y += checkerSize) {
    for (let x = 0; x < viewW; x += checkerSize) {
      if ((Math.floor(x / checkerSize) + Math.floor(y / checkerSize)) % 2 === 0) {
        ctx.fillRect(x, y, checkerSize, checkerSize);
      }
    }
  }

  const gridW = doc.cols * cellSize;
  const gridH = doc.rows * cellSize;

  // Grid paper background (slightly different from workspace)
  ctx.fillStyle = inkGhostColor;
  ctx.fillRect(gx, gy, gridW, gridH);

  // Painted cells
  for (const key of Object.keys(doc.cells)) {
    const [c, r] = key.split(',').map(Number);
    const idx = doc.cells[key];
    const color = doc.palette[idx];
    if (!color) continue;
    ctx.fillStyle = color.rgb;
    ctx.fillRect(gx + c * cellSize, gy + r * cellSize, cellSize, cellSize);
  }

  // Cell grid lines
  ctx.strokeStyle = inkFaintColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let c = 0; c <= doc.cols; c++) {
    const x = Math.round(gx + c * cellSize) + 0.5;
    ctx.moveTo(x, gy);
    ctx.lineTo(x, gy + gridH);
  }
  for (let r = 0; r <= doc.rows; r++) {
    const y = Math.round(gy + r * cellSize) + 0.5;
    ctx.moveTo(gx, y);
    ctx.lineTo(gx + gridW, y);
  }
  ctx.stroke();

  // Outer grid border — heavier
  ctx.strokeStyle = inkSoftColor;
  ctx.lineWidth = 2;
  ctx.strokeRect(gx + 0.5, gy + 0.5, gridW, gridH);

  // Headers
  if (drawHeaders) {
    ctx.fillStyle = inkSoftColor;
    const headerFontSize = Math.max(10, Math.min(13, cellSize * 0.4));
    ctx.font = `500 ${headerFontSize}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let c = 0; c < doc.cols; c++) {
      ctx.fillText(columnLabel(c), gx + c * cellSize + cellSize / 2, gy / 2);
    }
    ctx.textAlign = 'right';
    for (let r = 0; r < doc.rows; r++) {
      ctx.fillText(String(r + 1), gx - 6, gy + r * cellSize + cellSize / 2);
    }
    // Corner tick
    ctx.strokeStyle = inkFaintColor;
    ctx.beginPath();
    ctx.moveTo(gx - 4, gy);
    ctx.lineTo(gx, gy);
    ctx.lineTo(gx, gy - 4);
    ctx.stroke();
  }

  // Hover ring (signature two-tone affordance)
  if (hover && hover.col >= 0 && hover.row >= 0 &&
      hover.col < doc.cols && hover.row < doc.rows) {
    const x = gx + hover.col * cellSize;
    const y = gy + hover.row * cellSize;
    const outer = ringOuter ?? inkColor;
    const inner = ringInner ?? '#ffffff';

    ctx.strokeStyle = outer;
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 1.5, y + 1.5, cellSize - 3, cellSize - 3);
    ctx.strokeStyle = inner;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 3.5, y + 3.5, cellSize - 7, cellSize - 7);
  }
}
