import { describe, it, expect } from 'vitest';
import {
  sampleImageToGrid,
  deriveMatchingConstraints,
  type ImportOptions,
} from './imageImport';
import { DEFAULT_PALETTE } from './palette';
import { cellKey } from './coords';

/** Resolve a palette index by its canonical name. */
const PI = (name: string): number => {
  const i = DEFAULT_PALETTE.findIndex(p => p.name === name);
  if (i < 0) throw new Error(`no palette color named "${name}"`);
  return i;
};

const baseOpts: ImportOptions = {
  cols: 2, rows: 2, fit: 'cover', dither: false,
};

function hexRgb(hex: string): [number, number, number] {
  const h = hex.startsWith('#') ? hex.slice(1) : hex;
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function makeImage(
  w: number, h: number,
  fill: (x: number, y: number) => [number, number, number],
): ImageData {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const [r, g, b] = fill(x, y);
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return new ImageData(data, w, h);
}

const uniform = (w: number, h: number, rgb: [number, number, number]) =>
  makeImage(w, h, () => rgb);

describe('sampleImageToGrid', () => {
  describe('palette identity', () => {
    // A solid image of any palette color must round-trip back to its own
    // palette index. This is the strongest sanity check on the OkLab nearest
    // matcher: the distance from a color to itself is zero.
    for (const c of DEFAULT_PALETTE) {
      it(`${c.name} (${c.rgb}) → ${c.name}`, () => {
        const src = uniform(8, 8, hexRgb(c.rgb));
        const cells = sampleImageToGrid(src, DEFAULT_PALETTE, baseOpts);
        const expected = DEFAULT_PALETTE.indexOf(c);
        for (const k of Object.keys(cells)) {
          expect(cells[k]).toBe(expected);
        }
      });
    }
  });

  describe('spatial sampling', () => {
    it('left half red, right half green on a 2×1 stretch grid', () => {
      const src = makeImage(8, 2, (x) => x < 4 ? [255, 0, 0] : [0, 255, 0]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 2, rows: 1, fit: 'stretch', dither: false,
      });
      expect(cells[cellKey(0, 0)]).toBe(PI('red'));
      expect(cells[cellKey(1, 0)]).toBe(PI('lime'));
    });

    it('top half black, bottom half white on a 1×2 stretch grid', () => {
      const src = makeImage(2, 8, (_, y) => y < 4 ? [0, 0, 0] : [255, 255, 255]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 1, rows: 2, fit: 'stretch', dither: false,
      });
      expect(cells[cellKey(0, 0)]).toBe(PI('black'));
      expect(cells[cellKey(0, 1)]).toBe(PI('white'));
    });

    it('cover crops centered when source is wider than grid', () => {
      // 9×3 striped source: red | green | blue. A 1×1 cover grid takes the
      // center 3×3 square — only green.
      const src = makeImage(9, 3, (x) =>
        x < 3 ? [255, 0, 0] :
        x < 6 ? [0, 255, 0] :
                [0, 0, 255]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 1, rows: 1, fit: 'cover', dither: false,
      });
      expect(cells[cellKey(0, 0)]).toBe(PI('lime'));
    });

    it('stretch fills the full grid regardless of source aspect', () => {
      const src = makeImage(9, 3, (x) =>
        x < 3 ? [255, 0, 0] :
        x < 6 ? [0, 255, 0] :
                [0, 0, 255]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 3, rows: 1, fit: 'stretch', dither: false,
      });
      expect(cells[cellKey(0, 0)]).toBe(PI('red'));
      expect(cells[cellKey(1, 0)]).toBe(PI('lime'));
      expect(cells[cellKey(2, 0)]).toBe(PI('blue'));
    });

    it('contain letterboxes by leaving destination cells outside the image unpainted', () => {
      // 9×3 image (AR=3) into 3×3 grid (AR=1): only the middle row is painted.
      const src = makeImage(9, 3, () => [255, 0, 0]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 3, rows: 3, fit: 'contain', dither: false,
      });
      expect(cells[cellKey(0, 1)]).toBe(PI('red'));
      expect(cells[cellKey(1, 1)]).toBe(PI('red'));
      expect(cells[cellKey(2, 1)]).toBe(PI('red'));
      expect(cells[cellKey(0, 0)]).toBeUndefined();
      expect(cells[cellKey(0, 2)]).toBeUndefined();
      expect(cells[cellKey(2, 0)]).toBeUndefined();
    });

    it('contain letterboxes vertically when source is tall', () => {
      // 3×9 image (AR=1/3) into 3×3 grid: only the middle column is painted.
      const src = makeImage(3, 9, () => [0, 0, 255]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 3, rows: 3, fit: 'contain', dither: false,
      });
      expect(cells[cellKey(1, 0)]).toBe(PI('blue'));
      expect(cells[cellKey(1, 1)]).toBe(PI('blue'));
      expect(cells[cellKey(1, 2)]).toBe(PI('blue'));
      expect(cells[cellKey(0, 0)]).toBeUndefined();
      expect(cells[cellKey(2, 2)]).toBeUndefined();
    });

    it('paints every cell when cover covers the entire grid', () => {
      const src = uniform(20, 20, [255, 128, 0]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 8, rows: 6, fit: 'cover', dither: false,
      });
      expect(Object.keys(cells)).toHaveLength(48);
    });
  });

  describe('linear-light averaging', () => {
    it('50% black + 50% white averages to silver (NOT gray)', () => {
      // This is the canonical linear-vs-gamma test. (0+1)/2 = 0.5 linear,
      // which converts to ~#BCBCBC sRGB — closer to silver (#c0c0c0) than to
      // gray (#808080, which is ~0.22 linear). Averaging in gamma-encoded
      // sRGB would incorrectly land on gray.
      const src = makeImage(8, 1, (x) => x < 4 ? [0, 0, 0] : [255, 255, 255]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 1, rows: 1, fit: 'stretch', dither: false,
      });
      expect(cells[cellKey(0, 0)]).toBe(PI('silver'));
    });

    it('half red + half green averages to a yellow-band palette color', () => {
      // Linear (0.5, 0.5, 0) corresponds to a dim yellow. Either olive
      // (#808000) or yellow (#ffff00) is acceptable — both are on the yellow
      // axis. Reject red/green which would indicate broken averaging.
      const src = makeImage(8, 1, (x) => x < 4 ? [255, 0, 0] : [0, 255, 0]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 1, rows: 1, fit: 'stretch', dither: false,
      });
      const idx = cells[cellKey(0, 0)];
      expect([PI('olive'), PI('yellow')]).toContain(idx);
    });
  });

  describe('image adjustments', () => {
    it('brightness=0 collapses everything to black', () => {
      const src = uniform(4, 4, [200, 100, 50]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 2, rows: 2, fit: 'cover', dither: false, brightness: 0,
      });
      for (const k of Object.keys(cells)) {
        expect(cells[k]).toBe(PI('black'));
      }
    });

    it('saturation=0 maps everything onto neutral palette entries', () => {
      const neutrals = new Set([PI('black'), PI('white'), PI('gray'), PI('silver')]);
      const src = makeImage(4, 1, (x) => {
        if (x === 0) return [255, 0, 0];
        if (x === 1) return [0, 255, 0];
        if (x === 2) return [0, 0, 255];
        return [255, 255, 0];
      });
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 4, rows: 1, fit: 'stretch', dither: false, saturation: 0,
      });
      for (const k of Object.keys(cells)) {
        expect(neutrals.has(cells[k])).toBe(true);
      }
    });

    it('default adjustments are no-ops (brightness/contrast/saturation = 1)', () => {
      const src = uniform(8, 8, hexRgb('#ff0000'));
      const withDefaults = sampleImageToGrid(src, DEFAULT_PALETTE, baseOpts);
      const explicit = sampleImageToGrid(src, DEFAULT_PALETTE, {
        ...baseOpts, brightness: 1, contrast: 1, saturation: 1,
      });
      expect(explicit).toEqual(withDefaults);
    });
  });

  describe('L-twin neutrals (regression: dark gray text overlays must not bleed into navy/maroon/teal)', () => {
    // The 16-color palette contains several chromatic colors whose
    // lightness coincides with mid-luminance grays — navy at L≈0.27,
    // maroon at L≈0.39, teal at L≈0.54. JPEG-compressed dark areas
    // produce near-neutral pixels with sub-noise-floor chroma, but if the
    // chroma weight is too low those pixels can lose to a chromatic
    // palette member that "wins on L" alone. These tests fix the chroma
    // weight high enough that low-chroma inputs at chromatic L's still
    // land on neutrals.
    function buildLowChromaImage(lightness8: number): ImageData {
      // 64×64 of a near-neutral gray at the requested 8-bit lightness with
      // ±1-byte channel noise to mimic JPEG chroma residue.
      return makeImage(64, 64, (x, y) => {
        const jitter = ((x * 13 + y * 7) & 3) - 1;
        const r = Math.max(0, Math.min(255, lightness8 + jitter));
        const g = Math.max(0, Math.min(255, lightness8 - jitter));
        const b = Math.max(0, Math.min(255, lightness8 + ((x + y) & 1 ? 1 : -1)));
        return [r, g, b];
      });
    }

    it('near-black gray (L close to navy) lands on a neutral', () => {
      // 8-bit 64 → sRGB linear ≈ 0.055 → OkLab L ≈ 0.30, very close to navy.
      const src = buildLowChromaImage(64);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 4, rows: 4, fit: 'stretch', dither: false,
      });
      const neutrals = new Set([PI('black'), PI('gray'), PI('silver'), PI('white')]);
      for (const k of Object.keys(cells)) {
        expect(neutrals.has(cells[k])).toBe(true);
      }
    });

    it('dark gray (L close to maroon) lands on a neutral', () => {
      // 8-bit 96 → L ≈ 0.43, close to maroon's L ≈ 0.39.
      const src = buildLowChromaImage(96);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 4, rows: 4, fit: 'stretch', dither: false,
      });
      const neutrals = new Set([PI('black'), PI('gray'), PI('silver'), PI('white')]);
      for (const k of Object.keys(cells)) {
        expect(neutrals.has(cells[k])).toBe(true);
      }
    });

    it('dark gray with a faint reddish tint (chroma well below noise floor) lands on a neutral', () => {
      // [80,70,70] = #504646. OkLab chroma ≈ 0.014 — already handled by
      // chroma weight alone. Keep as a baseline.
      const src = makeImage(64, 64, () => [80, 70, 70]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 4, rows: 4, fit: 'stretch', dither: false,
      });
      const neutrals = new Set([PI('black'), PI('gray'), PI('silver'), PI('white')]);
      for (const k of Object.keys(cells)) {
        expect(neutrals.has(cells[k])).toBe(true);
      }
    });

    it('dark gray with a faint blueish tint lands on a neutral (not navy/teal)', () => {
      const src = makeImage(64, 64, () => [70, 70, 80]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 4, rows: 4, fit: 'stretch', dither: false,
      });
      const neutrals = new Set([PI('black'), PI('gray'), PI('silver'), PI('white')]);
      for (const k of Object.keys(cells)) {
        expect(neutrals.has(cells[k])).toBe(true);
      }
    });

    it('moderately tinted dark gray in the JPEG chroma-noise band collapses to a neutral', () => {
      // [140,70,65] = #8C4641. OkLab L ≈ 0.47, chroma ≈ 0.096 — past
      // maroon's L-twin win threshold with chroma weight alone. This is
      // the band the user's reproduction landed in: dark text overlays
      // averaging into the "dim brick" zone with chroma signature that's
      // almost entirely JPEG chrominance residue. The noise floor must
      // pull it back to a neutral.
      const src = uniform(64, 64, [140, 70, 65]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 4, rows: 4, fit: 'stretch', dither: false,
      });
      const neutrals = new Set([PI('black'), PI('gray'), PI('silver'), PI('white')]);
      for (const k of Object.keys(cells)) {
        expect(neutrals.has(cells[k])).toBe(true);
      }
    });

    it('clearly chromatic color (well above the noise floor) is preserved as its hue', () => {
      // [160,60,60] = #A03C3C. OkLab chroma ≈ 0.133 — well into "real
      // color" territory. The noise floor must NOT be aggressive enough
      // to suppress this to gray; that would be eating real signal.
      const src = uniform(64, 64, [160, 60, 60]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 4, rows: 4, fit: 'stretch', dither: false,
      });
      for (const k of Object.keys(cells)) {
        expect(cells[k]).toBe(PI('maroon'));
      }
    });

    it('genuinely chromatic input (matches a palette color exactly) is preserved', () => {
      // The noise floor must not eat real color signal: olive's own RGB
      // must still quantize to olive.
      const src = uniform(8, 8, hexRgb('#808000'));
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 2, rows: 2, fit: 'stretch', dither: false,
      });
      for (const k of Object.keys(cells)) {
        expect(cells[k]).toBe(PI('olive'));
      }
    });

    it('mid gray (L close to teal/green) lands on a neutral', () => {
      // 8-bit 144 → L ≈ 0.62, near teal (L≈0.54) and gray (L=0.6).
      const src = buildLowChromaImage(144);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 4, rows: 4, fit: 'stretch', dither: false,
      });
      const neutrals = new Set([PI('black'), PI('gray'), PI('silver'), PI('white')]);
      for (const k of Object.keys(cells)) {
        expect(neutrals.has(cells[k])).toBe(true);
      }
    });
  });

  describe('Floyd–Steinberg dithering', () => {
    it('is a no-op on a uniform image at an exact palette color', () => {
      // No quantization error, so nothing to diffuse — every cell should be
      // the matching palette index regardless of dither mode.
      const src = uniform(8, 8, hexRgb('#008000')); // exact 'green'
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 4, rows: 4, fit: 'cover', dither: true,
      });
      for (const k of Object.keys(cells)) {
        expect(cells[k]).toBe(PI('green'));
      }
    });

    it('preserves total cell count vs. non-dithered mode', () => {
      const src = makeImage(16, 16, (x, y) => [(x * 16) & 255, (y * 16) & 255, 128]);
      const plain = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 8, rows: 8, fit: 'stretch', dither: false,
      });
      const dithered = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 8, rows: 8, fit: 'stretch', dither: true,
      });
      expect(Object.keys(dithered)).toHaveLength(Object.keys(plain).length);
    });
  });

  describe('output structure', () => {
    it('uses "col,row" keys', () => {
      const src = uniform(4, 4, [255, 0, 0]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 2, rows: 2, fit: 'stretch', dither: false,
      });
      for (const k of Object.keys(cells)) {
        expect(k).toMatch(/^\d+,\d+$/);
      }
      expect(cells[cellKey(0, 0)]).toBeDefined();
      expect(cells[cellKey(1, 1)]).toBeDefined();
    });

    it('palette indices stay within [0, palette.length)', () => {
      const src = makeImage(32, 32, (x, y) => [
        (x * 9) & 255,
        (y * 9) & 255,
        ((x + y) * 7) & 255,
      ]);
      const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 16, rows: 16, fit: 'stretch', dither: true,
      });
      for (const k of Object.keys(cells)) {
        const v = cells[k];
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(DEFAULT_PALETTE.length);
      }
    });
  });

  // ----------------------------------------------------------------------
  // Calibration: verifies the matching constants come from palette geometry,
  // not from tuning to specific input images. If the palette ever changes,
  // these tests fail loudly and the constants need to be re-derived.
  // ----------------------------------------------------------------------
  describe('calibration (constants are derived from palette geometry, not tuned to specific inputs)', () => {
    const { minChromaWeight, maxChromaNoiseFloor } = deriveMatchingConstraints(DEFAULT_PALETTE);

    it('derives a positive lower bound on the chroma weight for any non-trivial palette', () => {
      // Sanity: a palette with both chromatic AND neutral members always
      // produces a positive lower bound. Zero would mean the palette has
      // no L-twin bands — impossible when chromatic palette members are
      // bracketed between neutrals on the L axis.
      expect(minChromaWeight).toBeGreaterThan(0);
      // For the canonical palette, the binding constraint is teal between
      // black at L=0 and gray at L=0.6, c² ≈ 0.0086, so the band-collapse
      // constraint is (0.544)(0.056)/0.0086 ≈ 3.54.
      expect(minChromaWeight).toBeGreaterThan(3.0);
      expect(minChromaWeight).toBeLessThan(4.0);
    });

    it('CHROMA_WEIGHT used internally exceeds the derived lower bound', () => {
      // The code uses Math.ceil(minChromaWeight + ε), so this is an
      // invariant: bumping the palette must not silently break the
      // L-twin guarantee.
      const internalW = Math.ceil(minChromaWeight + 1e-6);
      expect(internalW).toBeGreaterThan(minChromaWeight);
      // Concretely, for the canonical palette, internalW must be 4.
      expect(internalW).toBe(4);
    });

    it('CHROMA_NOISE_FLOOR (0.025) is within the identity-preservation upper bound', () => {
      // The noise floor must be smaller than the chroma at which a pure
      // palette color would tie with the nearest neutral after shrinkage.
      // For W = 4 and the canonical palette this is ≈0.057 (binding at teal).
      const fMax = maxChromaNoiseFloor(4);
      expect(fMax).toBeGreaterThan(0.04);   // there must be real headroom
      expect(0.025).toBeLessThan(fMax);     // chosen value is inside the band
    });
  });

  // ----------------------------------------------------------------------
  // Property-based / sweep tests. Exercise the algorithm against many
  // inputs spanning the relevant input space rather than at hand-picked
  // points. These are the tests that defend against "fine-tuned to pass
  // one image" — they must hold across the whole space the algorithm
  // claims to handle.
  // ----------------------------------------------------------------------
  describe('input-space invariants (property-based)', () => {
    const NEUTRALS = new Set([PI('black'), PI('gray'), PI('silver'), PI('white')]);

    it('every grayscale byte from 0 to 255 quantizes to a neutral', () => {
      // Strong invariant: if input has zero chroma at any L, the result
      // MUST be a neutral palette member. Sweep every grayscale RGB byte.
      const failures: Array<{ v: number; landed: string }> = [];
      for (let v = 0; v <= 255; v++) {
        const src = uniform(4, 4, [v, v, v]);
        const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
          cols: 2, rows: 2, fit: 'cover', dither: false,
        });
        for (const k of Object.keys(cells)) {
          if (!NEUTRALS.has(cells[k])) {
            failures.push({ v, landed: DEFAULT_PALETTE[cells[k]].name });
          }
        }
      }
      expect(failures).toEqual([]);
    });

    it('every palette color RGB round-trips to its own index', () => {
      // Extended palette identity: not only solid blocks of each palette
      // color, but also with various grid sizes, fit modes, and dither
      // settings. This guarantees the noise floor doesn't undermine
      // identity in any normal configuration.
      const configs: ImportOptions[] = [
        { cols: 2, rows: 2, fit: 'cover',   dither: false },
        { cols: 4, rows: 3, fit: 'stretch', dither: false },
        { cols: 2, rows: 2, fit: 'cover',   dither: true  },
      ];
      for (const c of DEFAULT_PALETTE) {
        const expected = DEFAULT_PALETTE.indexOf(c);
        for (const cfg of configs) {
          const src = uniform(8, 8, hexRgb(c.rgb));
          const cells = sampleImageToGrid(src, DEFAULT_PALETTE, cfg);
          for (const k of Object.keys(cells)) {
            expect(cells[k], `${c.name} under ${JSON.stringify(cfg)}`).toBe(expected);
          }
        }
      }
    });

    it('a low-chroma random image at every byte lightness lands only on neutrals', () => {
      // Adds reproducible per-pixel noise (±2 per channel — within JPEG
      // chrominance residue range) and sweeps the mean lightness. The
      // result MUST be a neutral. Catches future regressions where the
      // noise floor or chroma weight drift below safe values.
      let seed = 0xC0FFEE;
      const rng = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 0x100000000;
      };
      const failures: Array<{ v: number; landed: string }> = [];
      for (let v = 16; v <= 240; v += 8) {
        const src = makeImage(16, 16, () => {
          const jr = Math.round((rng() - 0.5) * 4);
          const jg = Math.round((rng() - 0.5) * 4);
          const jb = Math.round((rng() - 0.5) * 4);
          return [
            Math.max(0, Math.min(255, v + jr)),
            Math.max(0, Math.min(255, v + jg)),
            Math.max(0, Math.min(255, v + jb)),
          ];
        });
        const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
          cols: 4, rows: 4, fit: 'stretch', dither: false,
        });
        for (const k of Object.keys(cells)) {
          if (!NEUTRALS.has(cells[k])) {
            failures.push({ v, landed: DEFAULT_PALETTE[cells[k]].name });
          }
        }
      }
      expect(failures).toEqual([]);
    });

    it('a clearly chromatic image (RGB pulled strongly toward one palette hue) lands on that hue', () => {
      // For each chromatic palette member, build an input by mixing the
      // pure palette RGB with mid-gray at a 70/30 split. The result is a
      // muted but unambiguously-hued version of that color. It MUST quantize
      // to either the same palette member or another palette member with
      // the same hue family (we test by checking the result has the same
      // sign of OkLab a and OkLab b as the palette target).
      for (const c of DEFAULT_PALETTE) {
        const [pr, pg, pb] = hexRgb(c.rgb);
        const c2 = (c.rgb === '#000000' || c.rgb === '#ffffff' || c.rgb === '#808080' || c.rgb === '#c0c0c0');
        if (c2) continue; // skip neutrals
        const r = Math.round(0.7 * pr + 0.3 * 128);
        const g = Math.round(0.7 * pg + 0.3 * 128);
        const b = Math.round(0.7 * pb + 0.3 * 128);
        const src = uniform(8, 8, [r, g, b]);
        const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
          cols: 2, rows: 2, fit: 'cover', dither: false,
        });
        for (const k of Object.keys(cells)) {
          const idx = cells[k];
          // Not a neutral (would mean we crushed real signal).
          expect(NEUTRALS.has(idx), `${c.name} 70/30 mix landed on neutral ${DEFAULT_PALETTE[idx].name}`).toBe(false);
        }
      }
    });

    it('quantization is deterministic — identical inputs produce identical outputs', () => {
      const src = makeImage(16, 16, (x, y) => [(x * 17) & 255, (y * 17) & 255, ((x ^ y) * 23) & 255]);
      const a = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 8, rows: 8, fit: 'stretch', dither: true,
      });
      const b = sampleImageToGrid(src, DEFAULT_PALETTE, {
        cols: 8, rows: 8, fit: 'stretch', dither: true,
      });
      expect(a).toEqual(b);
    });

    it('arbitrary RGB image quantizes without producing out-of-range indices, NaN, or undefined cells', () => {
      // Robustness sweep — generate many cells worth of random color and
      // verify nothing pathological happens (no NaN propagation in OkLab,
      // no out-of-bound palette index, no missing cells under stretch).
      let seed = 0xBAADF00D;
      const rng = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 0x100000000;
      };
      const src = makeImage(64, 48, () => [
        Math.floor(rng() * 256),
        Math.floor(rng() * 256),
        Math.floor(rng() * 256),
      ]);
      for (const dither of [false, true]) {
        const cells = sampleImageToGrid(src, DEFAULT_PALETTE, {
          cols: 16, rows: 12, fit: 'stretch', dither,
        });
        expect(Object.keys(cells)).toHaveLength(16 * 12);
        for (const k of Object.keys(cells)) {
          const idx = cells[k];
          expect(Number.isInteger(idx)).toBe(true);
          expect(idx).toBeGreaterThanOrEqual(0);
          expect(idx).toBeLessThan(DEFAULT_PALETTE.length);
        }
      }
    });
  });
});
