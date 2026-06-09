# Task T13: Migrate Gallery + GalleryCard

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md   (run `bunx tsc --noEmit` after the change)
- Read: ../knowledge/run-frontend-tests.md   (no tests added here; runner reference only)
- Read: ../knowledge/commit.md   (staging + co-author trailer)

## Dependencies
- Depends on: T09 (`src/state/drawingsStore.ts` — `useDrawings`, `createDrawing`, `deleteDrawing`, `duplicateDrawing`), T08 (`src/api/client.ts` — `getDrawing`), T02 (`shared/types.ts` — `DrawingMeta`)
- Depended on by: T16 (deletes `src/state/store.ts` + `src/data/mockDrawings.ts` once all consumers — Gallery/GalleryCard, Editor, Print — are migrated off `store.ts`)

## Scope
**Files:**
- Modify: `src/routes/Gallery.tsx`
- Modify: `src/components/GalleryCard.tsx`
- Test: none added (no React Testing Library / jsdom configured for this repo; the existing Vitest suite is Node-environment, pure-model only — see `../knowledge/run-frontend-tests.md`). Verification is `bunx tsc --noEmit` plus a manual smoke note.

**BOUNDARY — you MUST NOT modify any files outside this list.**
Do NOT touch `src/state/drawingsStore.ts`, `src/api/client.ts`, `src/render/thumbnail.ts`, `src/state/store.ts`, `src/data/mockDrawings.ts`, `shared/types.ts`, `src/components/NewDialog.tsx`, `src/components/ImportImageDialog.tsx`, `src/components/ConfirmDialog.tsx`, or any CSS — they are owned by other tasks (or unchanged) and are consumed read-only here.

## Positive Constraints (DO)
- Gallery imports its list + mutations ONLY from `~/state/drawingsStore` (`useDrawings`, `createDrawing`, `deleteDrawing`, `duplicateDrawing`).
- GalleryCard takes `{ meta: DrawingMeta; tilt?; onContextMenu? }` and resolves its own thumbnail.
- GalleryCard is the ONE allowed exception to the "components import only `drawingsStore`" rule: it MAY import `getDrawing` from `~/api/client` for its on-demand thumbnail read (a read that must not invalidate the list). See `interfaces.md` "GalleryCard props" note.
- The thumbnail cache key is exactly `gcb:thumb:<meta.id>:<meta.updatedAt>` (the `updatedAt` in the key is what busts the cache on edit). On hit, draw the cached PNG with no network; on miss, `getDrawing(meta.id)` → `renderThumbnail(sd.doc, 240)` → cache.
- `onCreate` / `onImport` / `onCreateFromImage` and the duplicate/delete handlers become `async` and `await` the store mutation before navigating.
- Use `import type { DrawingMeta, Document } from 'shared/types'` (type-only; `verbatimModuleSyntax` is on).
- Keep the existing `<Link to={`/d/${id}`}>`, the `tilt` CSS variable, and the touch long-press logic in GalleryCard byte-for-byte except where the `doc`→`meta` rename requires changes.
- Footer count uses `drawings.length`.

## Negative Constraints (DO NOT)
- DO NOT import from `~/state/store` anywhere (the legacy sync store is being retired; importing it keeps T16 blocked).
- DO NOT import `useStore`, `subscribe`, `listDrawings`, `renameDrawing`, or `getDrawing` from `~/state/store`.
- DO NOT pass a `doc` prop to `GalleryCard`; the meta list no longer carries full docs (`DrawingMeta` has no `doc`).
- DO NOT call `renderThumbnail` synchronously inside `useMemo` from a `doc` prop — there is no `doc` prop anymore; resolve in an effect.
- DO NOT add React Testing Library, jsdom, or any new dependency.
- DO NOT use `localStorage` without guarding for its absence — wrap reads/writes in try/catch (the cache is best-effort; a quota/availability failure must not break rendering).
- DO NOT change the gallery's visual structure, class names, or the `SwatchMark` helper.
- DO NOT `git add -A`; stage only the two files in Scope.

## Implementation Steps

- [ ] **Step 1: Rewrite `src/components/GalleryCard.tsx` to resolve its own thumbnail from `meta`.**

  Replace the ENTIRE file with the following. Changes from the current version: `Props` now takes `meta: DrawingMeta` (no `doc`, no `id`, no `updatedAt`); the thumbnail moves from a synchronous `useMemo(renderThumbnail(doc))` to a `useState` + `useEffect` that consults the `gcb:thumb:<id>:<updatedAt>` localStorage cache and falls back to `getDrawing(meta.id)`; title/size now come from `meta`. The `relativeTime` helper, the `Link`, the `tilt` CSS var, and the long-press handlers are preserved.

  ```tsx
  import { useEffect, useRef, useState } from 'react';
  import { Link } from 'react-router-dom';
  import type { DrawingMeta } from 'shared/types';
  import { getDrawing } from '~/api/client';
  import { renderThumbnail } from '~/render/thumbnail';
  import './GalleryCard.css';

  type Props = {
    meta: DrawingMeta;
    /** Display rotation in degrees for hand-placed-paper feel. */
    tilt?: number;
    onContextMenu?: (e: React.MouseEvent | React.PointerEvent) => void;
  };

  function relativeTime(ms: number): string {
    const diff = Date.now() - ms;
    if (diff < 60_000) return 'just now';
    if (diff < 3_600_000) {
      const m = Math.floor(diff / 60_000);
      return `${m} minute${m === 1 ? '' : 's'} ago`;
    }
    if (diff < 86_400_000) {
      const h = Math.floor(diff / 3_600_000);
      return `${h} hour${h === 1 ? '' : 's'} ago`;
    }
    if (diff < 7 * 86_400_000) {
      const d = Math.floor(diff / 86_400_000);
      return `${d} day${d === 1 ? '' : 's'} ago`;
    }
    return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  /** Best-effort localStorage read; never throws. */
  function readCache(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  /** Best-effort localStorage write; never throws (quota/availability is non-fatal). */
  function writeCache(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* cache is best-effort */
    }
  }

  export function GalleryCard({ meta, tilt = 0, onContextMenu }: Props) {
    const [thumb, setThumb] = useState<string | null>(null);
    const lpRef = useRef<number | null>(null);

    useEffect(() => {
      const cacheKey = `gcb:thumb:${meta.id}:${meta.updatedAt}`;
      const cached = readCache(cacheKey);
      if (cached) {
        setThumb(cached);
        return;
      }
      let cancelled = false;
      void (async () => {
        const sd = await getDrawing(meta.id);
        if (cancelled || !sd) return;
        const png = renderThumbnail(sd.doc, 240);
        if (png) {
          writeCache(cacheKey, png);
          setThumb(png);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [meta.id, meta.updatedAt]);

    const handlePointerDown: React.PointerEventHandler = (e) => {
      if (e.pointerType !== 'touch') return;
      if (lpRef.current != null) window.clearTimeout(lpRef.current);
      lpRef.current = window.setTimeout(() => {
        onContextMenu?.(e);
      }, 450);
    };
    const cancelLp = () => {
      if (lpRef.current != null) { window.clearTimeout(lpRef.current); lpRef.current = null; }
    };

    return (
      <Link
        to={`/d/${meta.id}`}
        className="gallery-card"
        style={{ '--tilt': `${tilt}deg` } as React.CSSProperties}
        onContextMenu={(e) => { e.preventDefault(); onContextMenu?.(e); }}
        onPointerDown={handlePointerDown}
        onPointerUp={cancelLp}
        onPointerLeave={cancelLp}
        onPointerCancel={cancelLp}
      >
        <div className="card-paper">
          <div className="card-thumb">
            {thumb && <img src={thumb} alt="" aria-hidden />}
          </div>
          <div className="card-meta">
            <h3 className="card-title">{meta.title}</h3>
            <span className="card-time">{relativeTime(meta.updatedAt)}</span>
          </div>
          <span className="card-size eyebrow">{meta.cols} × {meta.rows}</span>
        </div>
      </Link>
    );
  }
  ```

- [ ] **Step 2: Rewrite `src/routes/Gallery.tsx` to consume `useDrawings` + async mutations.**

  Replace the ENTIRE file with the following. Changes from the current version: import from `~/state/drawingsStore` instead of `~/state/store`; `useStore(() => listDrawings())` becomes `const { data: drawings, status } = useDrawings()`; a loading panel renders while `status === 'loading'` and an error panel on `'error'`; `onCreate`/`onImport`/`onCreateFromImage` and the duplicate/delete handlers are `async` and `await` the mutation before navigating; `<GalleryCard>` is passed `meta={d}` (where `d: DrawingMeta`) instead of `id`/`doc`/`updatedAt`. The header, footer, dialogs, context menu, `tiltFor`, and `SwatchMark` are otherwise preserved.

  ```tsx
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
  ```

  > NOTE on the `duplicateDrawing`/`menu.id` closure: the original code read `menu.id` inside the handler and called `duplicateDrawing(menu.id)` synchronously. The new handler is `async` and `await`s the call; capture `menu.id` into a local before `await` is unnecessary here because `menu` is read at the top of the handler synchronously — but DO call `setMenu(null)` only after the `await` resolves (as written) so the menu stays open if the navigation id is needed. The `confirmDeleteId` value is likewise read once when the `onConfirm` fires; wrap the async `deleteDrawing` in `void` because `ConfirmDialog`'s `onConfirm` expects a `void`-returning callback.

- [ ] **Step 3: Type-check the change.**

  Run (from the repo root; command per `../knowledge/typecheck.md`):
  ```
  bunx tsc --noEmit
  ```
  Expected: no output, exit code 0. In particular, verify there is no remaining import of `~/state/store` and no `doc=`/`id=`/`updatedAt=` prop passed to `GalleryCard` (those would surface as type errors against the new `Props`). If `tsc` reports an error referencing `useStore`, `listDrawings`, or a `GalleryCard` prop, fix the offending line in the two Scope files only and re-run until clean.

  > Do NOT run `tsc` without `--noEmit` (emitting `.js` shadows breaks Vite — see `docs/kb/GOTCHAS.md`).

- [ ] **Step 4: Manual smoke verification (record, do not automate).**

  There is no RTL/jsdom harness in this repo, so confirm by reasoning + (optionally) `bun run dev` once the server tasks land:
  - Gallery renders a loading panel first, then the card grid once `useDrawings()` resolves to `success`.
  - Each `GalleryCard` shows its title, relative time, and `cols × rows` from `meta` (no `doc` needed for the label).
  - A warm gallery (cache populated under `gcb:thumb:<id>:<updatedAt>`) issues zero `GET /api/drawings/:id` requests; a cold one fetches each doc once to render + cache the thumbnail.
  - Create / import / duplicate / delete await their mutation; the list refetches (driven by `drawingsStore`'s invalidation) and the new/removed card appears/disappears without a manual reload.

  Note in the commit body that verification was type-check + manual reasoning (no automated UI test added).

- [ ] **Step 5: Commit ONLY this task's two files (with the co-author trailer).**

  ```
  git add src/routes/Gallery.tsx src/components/GalleryCard.tsx
  git commit -m "refactor(client): migrate Gallery + GalleryCard to async drawings store

  GalleryCard now takes DrawingMeta and resolves its own thumbnail via the
  gcb:thumb:<id>:<updatedAt> cache (miss -> getDrawing + renderThumbnail).
  Gallery consumes useDrawings() with loading/error states and awaits the
  async create/import/duplicate/delete mutations. Verified with bunx tsc
  --noEmit; no automated UI test added (no RTL/jsdom harness in repo).

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```

  Confirm staging is exactly the two files (no `git add -A`; unrelated KB/`CLAUDE.md` work is in the tree):
  ```
  git status --short
  ```
  Expected: the two Scope files appear staged (`M  src/...`); no other path is staged.

## Acceptance Criteria
- [ ] `src/components/GalleryCard.tsx` `Props` is exactly `{ meta: DrawingMeta; tilt?: number; onContextMenu?: (e: React.MouseEvent | React.PointerEvent) => void }` — matches `shared/interfaces.md` "GalleryCard props" exactly.
- [ ] GalleryCard resolves its thumbnail in a `useEffect` keyed on `[meta.id, meta.updatedAt]`, reading/writing cache key `gcb:thumb:${meta.id}:${meta.updatedAt}`, falling back to `getDrawing(meta.id)` from `~/api/client`; localStorage access is guarded against throwing.
- [ ] GalleryCard renders `meta.title`, `relativeTime(meta.updatedAt)`, and `meta.cols × meta.rows`; keeps `<Link to={`/d/${meta.id}`}>`, the `--tilt` CSS var, and the long-press handlers.
- [ ] `GalleryCard` imports `getDrawing` from `~/api/client` (the documented exception) and imports nothing from `~/state/store`.
- [ ] `Gallery.tsx` imports `useDrawings`, `createDrawing`, `deleteDrawing`, `duplicateDrawing` from `~/state/drawingsStore` and nothing from `~/state/store`.
- [ ] `Gallery.tsx` uses `const { data: drawings, status } = useDrawings()`, renders a loading panel when `status === 'loading'` and an error panel when `status === 'error'`, and passes `meta={d}` (not `doc`/`id`/`updatedAt`) to each `GalleryCard`.
- [ ] `onCreate`/`onImport`/`onCreateFromImage` and the duplicate/delete handlers are async and `await` the store mutation before navigating; footer count uses `drawings.length`.
- [ ] `bunx tsc --noEmit` exits 0 with no output.
- [ ] No files outside Scope (`src/routes/Gallery.tsx`, `src/components/GalleryCard.tsx`) were modified; the commit stages exactly those two files with the co-author trailer.
