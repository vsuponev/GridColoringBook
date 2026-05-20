import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Document } from 'shared/types';
import { Dialog } from './Dialog';
import { DEFAULT_PALETTE } from '~/model/palette';
import {
  fileToImageData,
  sampleImageToGrid,
  type FitMode,
} from '~/model/imageImport';
import './ImportImageDialog.css';

type Props = {
  onCreate: (doc: Document) => void;
  onClose: () => void;
};

const MAX_DIM = 60; // mirrors NewDialog / ResizeDialog
const MIN_DIM = 4;

export function ImportImageDialog({ onCreate, onClose }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [imageData, setImageData] = useState<ImageData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  const [cols, setCols] = useState(32);
  const [rows, setRows] = useState(32);
  const [fit, setFit] = useState<FitMode>('cover');
  const [dither, setDither] = useState(false);
  const [brightness, setBrightness] = useState(1);
  const [contrast, setContrast] = useState(1);
  const [saturation, setSaturation] = useState(1);
  const [title, setTitle] = useState('Imported');

  // Decode → ImageData on file change, then suggest grid dimensions from aspect ratio.
  useEffect(() => {
    if (!file) { setImageData(null); return; }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fileToImageData(file)
      .then((id) => {
        if (cancelled) return;
        setImageData(id);
        const ar = id.width / id.height;
        const long = 32;
        if (ar >= 1) {
          setCols(long);
          setRows(clamp(Math.round(long / ar), MIN_DIM, MAX_DIM));
        } else {
          setRows(long);
          setCols(clamp(Math.round(long * ar), MIN_DIM, MAX_DIM));
        }
        setTitle((file.name.replace(/\.[^.]+$/, '') || 'Imported').trim());
      })
      .catch((err: Error) => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [file]);

  const cells = useMemo(() => {
    if (!imageData) return null;
    return sampleImageToGrid(imageData, DEFAULT_PALETTE, {
      cols, rows, fit, dither, brightness, contrast, saturation,
    });
  }, [imageData, cols, rows, fit, dither, brightness, contrast, saturation]);

  const previewRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Target a generous on-screen size; nearest-neighbor upscale shows cell edges.
    const px = Math.max(4, Math.floor(360 / Math.max(cols, rows)));
    canvas.width = cols * px;
    canvas.height = rows * px;
    ctx.imageSmoothingEnabled = false;
    // Soft paper backdrop for unpainted (letterbox) cells.
    ctx.fillStyle = 'rgba(0,0,0,0)';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!cells) return;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const idx = cells[`${x},${y}`];
        if (idx === undefined) continue;
        ctx.fillStyle = DEFAULT_PALETTE[idx].rgb;
        ctx.fillRect(x * px, y * px, px, px);
      }
    }
  }, [cells, cols, rows]);

  // Source preview — draw the decoded ImageData scaled-to-fit.
  const sourceRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = sourceRef.current;
    if (!canvas || !imageData) return;
    const maxW = 220, maxH = 280;
    const k = Math.min(maxW / imageData.width, maxH / imageData.height, 1);
    const w = Math.max(1, Math.round(imageData.width * k));
    const h = Math.max(1, Math.round(imageData.height * k));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // putImageData ignores transforms, so paint via an offscreen.
    const off = document.createElement('canvas');
    off.width = imageData.width;
    off.height = imageData.height;
    off.getContext('2d')?.putImageData(imageData, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(off, 0, 0, w, h);
  }, [imageData]);

  const onPick = useCallback((f: File | null) => {
    setFile(f);
    if (!f) {
      setImageData(null);
      setError(null);
    }
  }, []);

  // Drag & drop. Track depth so nested elements firing dragleave don't
  // prematurely clear the highlight.
  const onDragEnter = (e: React.DragEvent) => {
    if (!hasFileItem(e.dataTransfer)) return;
    e.preventDefault();
    dragDepth.current++;
    setDragging(true);
  };
  const onDragOver = (e: React.DragEvent) => {
    if (!hasFileItem(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (!hasFileItem(e.dataTransfer)) return;
    e.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (!dropped) return;
    if (!isAcceptedImage(dropped)) {
      setError(`"${dropped.name}" is not a PNG, JPG, or WebP image.`);
      return;
    }
    onPick(dropped);
  };

  const commit = () => {
    if (!cells || !imageData) return;
    onCreate({
      version: 1,
      title: title.trim() || 'Imported',
      cols,
      rows,
      palette: DEFAULT_PALETTE.map(c => ({ ...c })),
      cells,
    });
  };

  return (
    <Dialog title="Import image" onClose={onClose}>
      <p className="dialog-lede">
        Choose a PNG or JPG, or drag one into this dialog. We'll downsample it
        onto a 16-color grid using linear-light averaging and perceptual
        nearest-color matching.
      </p>

      <div
        className={`import-dropwrap${dragging ? ' is-dragging' : ''}`}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
      {dragging && <div className="import-dropoverlay">Drop to import</div>}
      {!imageData && !loading && (
        <div className="import-dropzone">
          <label className="btn btn-primary">
            <span aria-hidden>↑</span>
            <span>Choose image…</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                onPick(f);
                e.currentTarget.value = '';
              }}
            />
          </label>
          <p className="import-hint">…or drag a picture here</p>
          {error && <p className="import-error">{error}</p>}
        </div>
      )}

      {loading && <p className="import-status">Decoding image…</p>}

      {imageData && cells && (
        <>
          <div className="import-previews">
            <figure className="import-source">
              <canvas ref={sourceRef} aria-label="Source image" />
              <figcaption>{file?.name ?? 'source'}</figcaption>
            </figure>
            <figure className="import-result">
              <canvas ref={previewRef} aria-label="Grid preview" />
              <figcaption>{cols} × {rows}, 16 colors{dither ? ', dithered' : ''}</figcaption>
            </figure>
          </div>

          <div className="dialog-body">
            <div className="field">
              <label htmlFor="imp-title">Title</label>
              <input
                id="imp-title"
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
              />
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="imp-cols">Columns</label>
                <input
                  id="imp-cols"
                  type="number"
                  min={MIN_DIM}
                  max={MAX_DIM}
                  value={cols}
                  onChange={e => setCols(clamp(parseInt(e.target.value || '0', 10), MIN_DIM, MAX_DIM))}
                />
              </div>
              <div className="field">
                <label htmlFor="imp-rows">Rows</label>
                <input
                  id="imp-rows"
                  type="number"
                  min={MIN_DIM}
                  max={MAX_DIM}
                  value={rows}
                  onChange={e => setRows(clamp(parseInt(e.target.value || '0', 10), MIN_DIM, MAX_DIM))}
                />
              </div>
            </div>

            <div className="field">
              <label>Fit</label>
              <div className="seg">
                {(['cover', 'contain', 'stretch'] as FitMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`seg-btn${fit === m ? ' is-active' : ''}`}
                    onClick={() => setFit(m)}
                  >
                    {m === 'cover' ? 'Crop to fill' : m === 'contain' ? 'Fit (letterbox)' : 'Stretch'}
                  </button>
                ))}
              </div>
            </div>

            <Slider label="Brightness" value={brightness} onChange={setBrightness} min={0.3} max={2} step={0.02} />
            <Slider label="Contrast"   value={contrast}   onChange={setContrast}   min={0.3} max={2} step={0.02} />
            <Slider label="Saturation" value={saturation} onChange={setSaturation} min={0}   max={2} step={0.02} />

            <label className="checkbox-row">
              <input type="checkbox" checked={dither} onChange={e => setDither(e.target.checked)} />
              <span>
                <strong>Dither</strong>
                <em> — fake intermediate colors via Floyd–Steinberg in OkLab. Adds grain but follows the original better.</em>
              </span>
            </label>

            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => onPick(null)}
            >
              Choose a different image
            </button>
          </div>
        </>
      )}
      {imageData && error && <p className="import-error">{error}</p>}
      </div>

      <div className="dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!imageData || !cells || loading}
          onClick={commit}
        >
          Create drawing
        </button>
      </div>
    </Dialog>
  );
}

function clamp(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, n));
}

const ACCEPTED_MIME = /^image\/(png|jpeg|webp)$/i;
const ACCEPTED_EXT = /\.(png|jpe?g|webp)$/i;

function isAcceptedImage(f: File): boolean {
  // Some sources omit/garble the MIME type, so accept by extension too.
  return ACCEPTED_MIME.test(f.type) || ACCEPTED_EXT.test(f.name);
}

function hasFileItem(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  if (dt.types) {
    for (let i = 0; i < dt.types.length; i++) if (dt.types[i] === 'Files') return true;
  }
  return false;
}

function Slider({
  label, value, onChange, min, max, step,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min: number; max: number; step: number;
}) {
  return (
    <div className="field slider-field">
      <label>
        <span>{label}</span>
        <span className="slider-val">{value.toFixed(2)}</span>
      </label>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        onDoubleClick={() => onChange(1)}
      />
    </div>
  );
}
