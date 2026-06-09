import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GalleryCard } from '~/components/GalleryCard';
import { NewDialog } from '~/components/NewDialog';
import { ImportImageDialog } from '~/components/ImportImageDialog';
import { ConfirmDialog } from '~/components/ConfirmDialog';
import { emptyDocument } from '~/model/document';
import { parse } from '~/model/gcp';
import { createDrawing, deleteDrawing, duplicateDrawing, useDrawings } from '~/state/drawingsStore';
import type { Document } from 'shared/types';
import './Gallery.css';

export function Gallery() {
  const navigate = useNavigate();
  const { data: drawings, status } = useDrawings();
  const [showNew, setShowNew] = useState(false);
  const [showImportImage, setShowImportImage] = useState(false);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const onCreate = async (cols: number, rows: number, title: string) => {
    const doc = emptyDocument(cols, rows, title);
    const id = await createDrawing(doc);
    setShowNew(false);
    navigate(`/d/${id}`);
  };

  const onImport = async (file: File) => {
    try {
      const text = await file.text();
      const doc = parse(text);
      const id = await createDrawing(doc);
      navigate(`/d/${id}`);
    } catch (err) {
      setImportError((err as Error).message);
    }
  };

  const onCreateFromImage = async (doc: Document) => {
    const id = await createDrawing(doc);
    setShowImportImage(false);
    navigate(`/d/${id}`);
  };

  // tilt seed for hand-placed feel (stable per id)
  const tiltFor = (id: string) => {
    let h = 0;
    for (const c of id) h = ((h << 5) - h + c.charCodeAt(0)) | 0;
    return ((h % 5) - 2) * 0.4;
  };

  return (
    <div className="gallery-shell" onClick={() => menu && setMenu(null)}>
      <header className="gallery-header">
        <div className="brand">
          <SwatchMark />
          <div>
            <span className="eyebrow">Grid Coloring Book</span>
            <h1 className="brand-title">Drawings</h1>
          </div>
        </div>

        <div className="brand-actions">
          <label className="btn btn-ghost" aria-label="Import .gcp">
            <span aria-hidden>↑</span>
            <span>Import .gcp</span>
            <input
              type="file"
              accept=".gcp,application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImport(f);
                e.currentTarget.value = '';
              }}
            />
          </label>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setShowImportImage(true)}
            aria-label="Import image"
          >
            <span aria-hidden>▦</span>
            <span>From image</span>
          </button>

          <button type="button" className="btn btn-primary" onClick={() => setShowNew(true)}>
            <span aria-hidden>+</span>
            <span>New drawing</span>
          </button>
        </div>
      </header>

      <hr className="rule" />

      <main className="gallery-grid-wrap">
        {status === 'loading' ? (
          <div className="gallery-empty">
            <p className="card-time">Loading drawings…</p>
          </div>
        ) : status === 'error' ? (
          <div className="gallery-empty">
            <p className="card-time">Could not load drawings. Check that the server is running.</p>
          </div>
        ) : drawings.length === 0 ? (
          <div className="gallery-empty">
            <button className="gallery-card gallery-card-new empty-cta" onClick={() => setShowNew(true)}>
              <div className="card-paper">
                <div className="card-thumb">+</div>
                <h3 className="card-title">Start your first drawing</h3>
              </div>
            </button>
          </div>
        ) : (
          <div className="gallery-grid">
            <button
              type="button"
              className="gallery-card gallery-card-new"
              onClick={() => setShowNew(true)}
            >
              <div className="card-paper">
                <div className="card-thumb">+</div>
                <h3 className="card-title">New drawing</h3>
              </div>
            </button>

            {drawings.map((d) => (
              <GalleryCard
                key={d.id}
                meta={d}
                tilt={tiltFor(d.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  const x = 'clientX' in e ? e.clientX : 0;
                  const y = 'clientY' in e ? e.clientY : 0;
                  setMenu({ id: d.id, x, y });
                }}
              />
            ))}
          </div>
        )}
      </main>

      <footer className="gallery-foot">
        <span>{drawings.length} drawing{drawings.length === 1 ? '' : 's'}</span>
        <span className="dot" aria-hidden>·</span>
        <span className="mono">grid coloring book / v1</span>
      </footer>

      {showNew && <NewDialog onCreate={onCreate} onClose={() => setShowNew(false)} />}

      {showImportImage && (
        <ImportImageDialog
          onCreate={onCreateFromImage}
          onClose={() => setShowImportImage(false)}
        />
      )}

      {importError !== null && (
        <ConfirmDialog
          title="Could not read .gcp file"
          message={importError}
          cancelLabel={null}
          onClose={() => setImportError(null)}
        />
      )}

      {confirmDeleteId !== null && (
        <ConfirmDialog
          title="Delete this drawing?"
          message="This cannot be undone."
          confirmLabel="Delete"
          danger
          onConfirm={() => { void deleteDrawing(confirmDeleteId); }}
          onClose={() => setConfirmDeleteId(null)}
        />
      )}

      {menu && (
        <div
          className="ctx-menu"
          style={{ top: menu.y, left: menu.x }}
          role="menu"
          onClick={(e) => e.stopPropagation()}
        >
          <button role="menuitem" onClick={async () => {
            const id = await duplicateDrawing(menu.id);
            setMenu(null);
            if (id) navigate(`/d/${id}`);
          }}>Duplicate</button>
          <button role="menuitem" onClick={() => {
            navigate(`/d/${menu.id}`);
            setMenu(null);
          }}>Open</button>
          <div className="dropdown-sep" />
          <button role="menuitem" className="danger" onClick={() => {
            setConfirmDeleteId(menu.id);
            setMenu(null);
          }}>Delete</button>
        </div>
      )}
    </div>
  );
}

/** Small palette-circle decorative mark next to the brand title. */
function SwatchMark() {
  const colors = ['#A56B3D', '#7AAE8A', '#D89C7F', '#345C7A'];
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden>
      <circle cx="14" cy="14" r="10" fill={colors[0]} />
      <circle cx="26" cy="14" r="10" fill={colors[1]} opacity="0.92" />
      <circle cx="14" cy="26" r="10" fill={colors[2]} opacity="0.92" />
      <circle cx="26" cy="26" r="10" fill={colors[3]} opacity="0.92" />
    </svg>
  );
}
