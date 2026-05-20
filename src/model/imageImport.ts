/**
 * Import a raster image (PNG/JPG) and quantize it onto an N-color palette laid
 * out as a cols × rows grid of single-color cells.
 *
 * Pipeline (see CLAUDE.md and the design spec §3 for why these choices):
 *   1. Decode pixels to linear-light sRGB. Averaging gamma-encoded sRGB
 *      darkens midtones — incorrect for downsampling.
 *   2. Build summed-area tables (integral images) for R, G, B so each cell's
 *      area average is O(1) regardless of source resolution.
 *   3. For each grid cell, compute its source rectangle from the fit mode,
 *      area-average to a linear-light RGB triple, apply optional brightness /
 *      contrast (in linear) and saturation (in OkLab).
 *   4. Convert to OkLab and pick the nearest palette index by squared
 *      Euclidean distance. OkLab is perceptually uniform — for a coarse
 *      16-color palette this avoids the classic RGB-distance failure modes
 *      (e.g. dark cyan landing on blue rather than teal).
 *   5. Optional Floyd–Steinberg error diffusion in OkLab to fake intermediate
 *      hues when the palette is sparse relative to the image content.
 *
 * No React, no DOM types (besides the standard ImageData / HTMLImageElement
 * used by `fileToImageData`).
 */
import type { CellMap, PaletteColor } from 'shared/types';
import { cellKey } from './coords';
import { DEFAULT_PALETTE } from './palette';

export type FitMode = 'cover' | 'contain' | 'stretch';

export type ImportOptions = {
  cols: number;
  rows: number;
  fit: FitMode;
  /** Floyd–Steinberg error diffusion in OkLab. Off by default. */
  dither: boolean;
  /** Linear-light multiplier; 1 = no change. */
  brightness?: number;
  /** Linear contrast around 0.5; 1 = no change. */
  contrast?: number;
  /** OkLab a/b axis multiplier; 1 = no change, 0 = grayscale. */
  saturation?: number;
};

// ---------------- color conversions ----------------

function srgbByteToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function linearRgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);
  return [
    0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  ];
}

function hexToOklab(hex: string): [number, number, number] {
  const h = hex.startsWith('#') ? hex.slice(1) : hex;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return linearRgbToOklab(srgbByteToLinear(r), srgbByteToLinear(g), srgbByteToLinear(b));
}

/**
 * Magnitude below which a palette member's chroma is treated as zero (a
 * "neutral"). Set tight — actual neutrals in the canonical palette are
 * exactly zero, and the smallest non-neutral chroma in the palette is
 * teal at ≈0.093, so 1e-3 cleanly separates the two classes.
 */
const NEUTRAL_CHROMA_THRESHOLD_SQ = 1e-4;

/**
 * Compute the constraints on the chroma weight and noise floor for a given
 * palette. Both constants are functions of palette geometry — they are NOT
 * tuned to specific input images. The math:
 *
 * **Chroma weight lower bound** (no L-twin band). For a chromatic palette
 * color C at lightness L_C with chroma² c², bracketed between two neutral
 * palette members at L_lo (just below L_C) and L_hi (just above L_C), C
 * wins the nearest-color contest over both neutrals for a zero-chroma
 * input in a band of L values. Solving the pair of inequalities for both
 * boundaries collapsing to a single point gives:
 *
 *     W ≥ (L_C − L_lo) · (L_hi − L_C) / c²
 *
 * for every bracketed chromatic palette member. (The intuition: the
 * worst case is *between* the bracketing neutrals, not at L = L_C —
 * checking only at L_C is necessary but not sufficient.) For the
 * canonical 16-color palette the binding constraint is teal at 3.54
 * (between black at 0 and gray at 0.6, chroma² = 0.0086), so W ≥ 4.
 *
 * **Noise floor upper bound** (preserves palette identity). The noise
 * floor F shrinks every input's chroma by a fixed magnitude before
 * matching. For palette identity (each palette color RGB → its own index)
 * to survive, the shrunken input must still be closer to its own palette
 * member than to the nearest neutral. Solving the inequality gives
 *     F < (W · c² + ΔL²) / (2 · W · c)
 * for every chromatic palette member, where ΔL is the distance to the
 * nearest neutral. The minimum across the palette is the binding upper
 * bound. For W = 4 and the canonical palette this is ≈0.057 (teal).
 *
 * **Noise floor lower bound** is an empirical/policy choice — it must be
 * large enough to suppress the chroma residue that JPEG 4:2:0 chrominance
 * subsampling deposits in flat dark regions (~0.02–0.04 OkLab in
 * practice). The chosen value (0.025) sits at the low end of that band,
 * trading off "kill more JPEG noise" against "preserve more dim-color
 * signal" toward signal preservation.
 */
export function deriveMatchingConstraints(palette: PaletteColor[]): {
  /** Smallest chroma weight that defeats every L-twin band for zero-chroma input. */
  minChromaWeight: number;
  /** Largest noise floor that preserves palette identity at the given weight. */
  maxChromaNoiseFloor: (W: number) => number;
} {
  const paletteLab = palette.map(p => hexToOklab(p.rgb));
  const neutralLs = paletteLab
    .filter(([, a, b]) => a * a + b * b < NEUTRAL_CHROMA_THRESHOLD_SQ)
    .map(([L]) => L)
    .sort((a, b) => a - b);
  const chromatics = paletteLab.filter(([, a, b]) => a * a + b * b >= NEUTRAL_CHROMA_THRESHOLD_SQ);

  // Bracketing neutrals: largest neutral L below L_C, smallest above.
  // Treats the [0, 1] interval as bounded by virtual neutrals at 0 and 1
  // if the palette doesn't include actual black/white.
  const bracketing = (L_C: number): { L_lo: number; L_hi: number } => {
    let L_lo = -Infinity;
    let L_hi = Infinity;
    for (const nL of neutralLs) {
      if (nL < L_C && nL > L_lo) L_lo = nL;
      if (nL > L_C && nL < L_hi) L_hi = nL;
    }
    if (L_lo === -Infinity) L_lo = 0;
    if (L_hi === Infinity) L_hi = 1;
    return { L_lo, L_hi };
  };

  const nearestNeutralDeltaSq = (L: number): number => {
    let best = Infinity;
    for (const nL of neutralLs) {
      const d = L - nL;
      const d2 = d * d;
      if (d2 < best) best = d2;
    }
    return best;
  };

  let maxConstraint = 0;
  for (const [L_C, a, b] of chromatics) {
    const c2 = a * a + b * b;
    const { L_lo, L_hi } = bracketing(L_C);
    const constraint = (L_C - L_lo) * (L_hi - L_C) / c2;
    if (constraint > maxConstraint) maxConstraint = constraint;
  }

  return {
    minChromaWeight: maxConstraint,
    maxChromaNoiseFloor: (W: number) => {
      let minF = Infinity;
      for (const [L, a, b] of chromatics) {
        const c2 = a * a + b * b;
        const c = Math.sqrt(c2);
        const fMax = (W * c2 + nearestNeutralDeltaSq(L)) / (2 * W * c);
        if (fMax < minF) minF = fMax;
      }
      return minF;
    },
  };
}

// Constants used by the matcher. Derived once per module load from
// DEFAULT_PALETTE. Round W up to the next integer for safety, choose F
// inside its allowed band, biased toward the empirical lower end.
const _CONSTRAINTS = deriveMatchingConstraints(DEFAULT_PALETTE);
const CHROMA_WEIGHT = Math.ceil(_CONSTRAINTS.minChromaWeight + 1e-6);  // = 3 for canonical
const CHROMA_NOISE_FLOOR = 0.025;  // empirical; verified < _CONSTRAINTS.maxChromaNoiseFloor(W) in tests

function nearestPaletteIndex(
  L: number, A: number, B: number,
  paletteLab: Array<[number, number, number]>,
): number {
  // Soft-attenuate input chroma by the noise floor. This is a uniform
  // shrink toward neutral: chroma magnitudes below the floor become
  // exactly zero, magnitudes above keep their hue but shed a fixed slice.
  const mag2 = A * A + B * B;
  if (mag2 > 0) {
    const mag = Math.sqrt(mag2);
    const scale = Math.max(0, mag - CHROMA_NOISE_FLOOR) / mag;
    A *= scale;
    B *= scale;
  }
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < paletteLab.length; i++) {
    const p = paletteLab[i];
    const dL = L - p[0];
    const dA = A - p[1];
    const dB = B - p[2];
    const d = dL * dL + CHROMA_WEIGHT * (dA * dA + dB * dB);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

// ---------------- core sampler ----------------

/**
 * Project the cols × rows destination grid onto the source image according
 * to the fit mode. Returns the source rectangle (in image pixels) and the
 * destination rectangle (in grid cells). Cells outside the destination rect
 * stay unpainted.
 */
function projectFit(
  srcW: number, srcH: number,
  cols: number, rows: number,
  fit: FitMode,
): {
  sx: number; sy: number; sw: number; sh: number;
  dx0: number; dy0: number; dx1: number; dy1: number;
} {
  if (fit === 'stretch') {
    return { sx: 0, sy: 0, sw: srcW, sh: srcH, dx0: 0, dy0: 0, dx1: cols, dy1: rows };
  }
  const imgAR = srcW / srcH;
  const gridAR = cols / rows;
  if (fit === 'cover') {
    let sw = srcW, sh = srcH, sx = 0, sy = 0;
    if (imgAR > gridAR) {
      sw = srcH * gridAR;
      sx = (srcW - sw) / 2;
    } else {
      sh = srcW / gridAR;
      sy = (srcH - sh) / 2;
    }
    return { sx, sy, sw, sh, dx0: 0, dy0: 0, dx1: cols, dy1: rows };
  }
  // contain: full image, letterboxed inside grid
  let dx0 = 0, dy0 = 0, dx1 = cols, dy1 = rows;
  if (imgAR > gridAR) {
    const fillRows = Math.max(1, Math.round(cols / imgAR));
    const margin = Math.floor((rows - fillRows) / 2);
    dy0 = Math.max(0, margin);
    dy1 = Math.min(rows, dy0 + fillRows);
  } else {
    const fillCols = Math.max(1, Math.round(rows * imgAR));
    const margin = Math.floor((cols - fillCols) / 2);
    dx0 = Math.max(0, margin);
    dx1 = Math.min(cols, dx0 + fillCols);
  }
  return { sx: 0, sy: 0, sw: srcW, sh: srcH, dx0, dy0, dx1, dy1 };
}

export function sampleImageToGrid(
  src: ImageData,
  palette: PaletteColor[],
  opts: ImportOptions,
): CellMap {
  const { cols, rows, fit, dither } = opts;
  const brightness = opts.brightness ?? 1;
  const contrast = opts.contrast ?? 1;
  const saturation = opts.saturation ?? 1;

  const W = src.width;
  const H = src.height;
  const data = src.data;

  const paletteLab = palette.map(p => hexToOklab(p.rgb));

  // Linear-light channels + summed-area tables.
  // Float64 SATs avoid precision loss on large images (W*H up to ~4M).
  const stride = W + 1;
  const ir = new Float64Array(stride * (H + 1));
  const ig = new Float64Array(stride * (H + 1));
  const ib = new Float64Array(stride * (H + 1));
  for (let y = 0; y < H; y++) {
    let accR = 0, accG = 0, accB = 0;
    const rowOff = (y + 1) * stride;
    const prevOff = y * stride;
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      accR += srgbByteToLinear(data[p]);
      accG += srgbByteToLinear(data[p + 1]);
      accB += srgbByteToLinear(data[p + 2]);
      const k = rowOff + x + 1;
      ir[k] = ir[prevOff + x + 1] + accR;
      ig[k] = ig[prevOff + x + 1] + accG;
      ib[k] = ib[prevOff + x + 1] + accB;
    }
  }

  const areaSum = (sat: Float64Array, x0: number, y0: number, x1: number, y1: number) =>
    sat[y1 * stride + x1] - sat[y0 * stride + x1] - sat[y1 * stride + x0] + sat[y0 * stride + x0];

  const { sx, sy, sw, sh, dx0, dy0, dx1, dy1 } = projectFit(W, H, cols, rows, fit);

  // Per-cell OkLab triple, plus a validity mask for unpainted (letterbox) cells.
  const cellLab = new Float32Array(cols * rows * 3);
  const valid = new Uint8Array(cols * rows);

  const dw = dx1 - dx0;
  const dh = dy1 - dy0;

  for (let cy = dy0; cy < dy1; cy++) {
    for (let cx = dx0; cx < dx1; cx++) {
      const u0 = (cx - dx0) / dw;
      const v0 = (cy - dy0) / dh;
      const u1 = (cx + 1 - dx0) / dw;
      const v1 = (cy + 1 - dy0) / dh;
      let x0 = Math.floor(sx + u0 * sw);
      let y0 = Math.floor(sy + v0 * sh);
      let x1 = Math.ceil(sx + u1 * sw);
      let y1 = Math.ceil(sy + v1 * sh);
      x0 = Math.max(0, Math.min(W, x0));
      y0 = Math.max(0, Math.min(H, y0));
      x1 = Math.max(0, Math.min(W, x1));
      y1 = Math.max(0, Math.min(H, y1));
      if (x1 <= x0 || y1 <= y0) continue;
      const n = (x1 - x0) * (y1 - y0);
      let r = areaSum(ir, x0, y0, x1, y1) / n;
      let g = areaSum(ig, x0, y0, x1, y1) / n;
      let b = areaSum(ib, x0, y0, x1, y1) / n;

      if (brightness !== 1) { r *= brightness; g *= brightness; b *= brightness; }
      if (contrast !== 1) {
        r = (r - 0.5) * contrast + 0.5;
        g = (g - 0.5) * contrast + 0.5;
        b = (b - 0.5) * contrast + 0.5;
      }
      if (r < 0) r = 0; else if (r > 1) r = 1;
      if (g < 0) g = 0; else if (g > 1) g = 1;
      if (b < 0) b = 0; else if (b > 1) b = 1;

      const lab = linearRgbToOklab(r, g, b);
      let L = lab[0], A = lab[1], B = lab[2];
      if (saturation !== 1) { A *= saturation; B *= saturation; }

      const off = (cy * cols + cx) * 3;
      cellLab[off] = L;
      cellLab[off + 1] = A;
      cellLab[off + 2] = B;
      valid[cy * cols + cx] = 1;
    }
  }

  const cells: CellMap = {};

  if (dither) {
    // Floyd–Steinberg in OkLab. Operate in scan order on the mutable buffer.
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const i = cy * cols + cx;
        if (!valid[i]) continue;
        const off = i * 3;
        const L = cellLab[off], A = cellLab[off + 1], B = cellLab[off + 2];
        const idx = nearestPaletteIndex(L, A, B, paletteLab);
        cells[cellKey(cx, cy)] = idx;
        const p = paletteLab[idx];
        const eL = L - p[0], eA = A - p[1], eB = B - p[2];
        const diffuse = (x: number, y: number, w: number) => {
          if (x < 0 || x >= cols || y < 0 || y >= rows) return;
          if (!valid[y * cols + x]) return;
          const o = (y * cols + x) * 3;
          cellLab[o]     += eL * w;
          cellLab[o + 1] += eA * w;
          cellLab[o + 2] += eB * w;
        };
        diffuse(cx + 1, cy,     7 / 16);
        diffuse(cx - 1, cy + 1, 3 / 16);
        diffuse(cx,     cy + 1, 5 / 16);
        diffuse(cx + 1, cy + 1, 1 / 16);
      }
    }
  } else {
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const i = cy * cols + cx;
        if (!valid[i]) continue;
        const off = i * 3;
        cells[cellKey(cx, cy)] = nearestPaletteIndex(cellLab[off], cellLab[off + 1], cellLab[off + 2], paletteLab);
      }
    }
  }

  return cells;
}

// ---------------- File → ImageData helper ----------------

/**
 * Decode a user-selected file into an ImageData, downscaling to `maxSide`
 * to keep SAT memory bounded (a 2048-on-the-long-side image uses ~96 MB of
 * Float64 SATs, which is fine; anything larger risks OOM on a Pi). Uses the
 * browser's high-quality resampler for the initial downscale — the sampler
 * does its own linear-light averaging from there.
 */
export async function fileToImageData(file: File, maxSide = 2048): Promise<ImageData> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error(`Could not decode "${file.name}". Is it a PNG or JPG?`));
      im.src = url;
    });
    let w = img.naturalWidth;
    let h = img.naturalHeight;
    if (!w || !h) throw new Error('Image has zero dimensions.');
    if (w > maxSide || h > maxSide) {
      const k = maxSide / Math.max(w, h);
      w = Math.max(1, Math.round(w * k));
      h = Math.max(1, Math.round(h * k));
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  } finally {
    URL.revokeObjectURL(url);
  }
}
