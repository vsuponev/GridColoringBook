import type { Document } from 'shared/types';

/** Render a low-headerless thumbnail of `doc` as a data URL (sync). */
export function renderThumbnail(doc: Document, size = 240): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Fit grid square with padding
  const PAD = 8;
  const cell = Math.max(
    1,
    Math.floor(Math.min((size - 2 * PAD) / doc.cols, (size - 2 * PAD) / doc.rows)),
  );
  const gridW = cell * doc.cols;
  const gridH = cell * doc.rows;
  const ox = Math.floor((size - gridW) / 2);
  const oy = Math.floor((size - gridH) / 2);

  // Paper background — read live theme tokens if available
  const docEl = document.documentElement;
  const themeIsDark =
    docEl.dataset.theme === 'dark' ||
    (docEl.dataset.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);

  ctx.fillStyle = themeIsDark ? '#1A1611' : '#FAF4E4';
  ctx.fillRect(0, 0, size, size);

  // Cells
  for (const k of Object.keys(doc.cells)) {
    const [c, r] = k.split(',').map(Number);
    const color = doc.palette[doc.cells[k]];
    if (!color) continue;
    ctx.fillStyle = color.rgb;
    ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
  }

  // Soft grid lines
  ctx.strokeStyle = themeIsDark ? 'rgba(240,232,214,0.12)' : 'rgba(42, 31, 18, 0.16)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  for (let c = 0; c <= doc.cols; c++) {
    const x = ox + c * cell + 0.5;
    ctx.moveTo(x, oy);
    ctx.lineTo(x, oy + gridH);
  }
  for (let r = 0; r <= doc.rows; r++) {
    const y = oy + r * cell + 0.5;
    ctx.moveTo(ox, y);
    ctx.lineTo(ox + gridW, y);
  }
  ctx.stroke();

  // Outer border
  ctx.strokeStyle = themeIsDark ? 'rgba(240,232,214,0.35)' : 'rgba(42, 31, 18, 0.4)';
  ctx.lineWidth = 1;
  ctx.strokeRect(ox + 0.5, oy + 0.5, gridW, gridH);

  return canvas.toDataURL('image/png');
}
