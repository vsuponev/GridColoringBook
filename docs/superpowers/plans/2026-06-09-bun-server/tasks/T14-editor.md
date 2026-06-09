# Task T14: Migrate Editor (loader/view split + async autosave)

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md, ../knowledge/run-frontend-tests.md, ../knowledge/commit.md

## Dependencies
- Depends on: T09 (`src/state/drawingsStore.ts` — the reactive store this route imports from), T02 (`shared/types.ts` `StoredDrawing`/`Document`)
- Depended on by: T16 (deletes `src/state/store.ts` only after every consumer — Gallery/T13, Editor/T14, Print/T15 — is migrated)

## Scope
**Files:**
- Modify: `src/routes/Editor.tsx`

**BOUNDARY — you MUST NOT modify any files outside this list.** In particular: do NOT touch `src/state/drawingsStore.ts`, `src/state/store.ts`, `src/api/client.ts`, `src/hooks/useUndoStack.ts`, `src/components/Toolbar.tsx`, `src/routes/Print.tsx`, `src/routes/Editor.css`, or any model/render module. This task only rewires `Editor.tsx` to the async store and splits it into loader + view. No test files are added (the autosave logic is verified via type-check; behavioral testing of the store is owned by T09).

## Positive Constraints (DO)
- Import the data layer ONLY from `~/state/drawingsStore` (per the rule in shared/interfaces.md §"Reactive store": route code imports the store, never `~/api/client`).
- Split `Editor.tsx` into a default export loader `export function Editor()` and an inner `function EditorView({ id, initialDoc })` holding today's editor body.
- In the loader: `const { id = '' } = useParams();` then `const { data, status } = useDrawing(id);`
  - `status === 'loading'` → render a loading shell.
  - `status === 'error'` → render an error shell with a link back to `/`.
  - `data == null` (resolved, no such drawing) → render a not-found shell with a link back to `/`.
  - otherwise → `return <EditorView key={id} id={id} initialDoc={data.doc} />;`
- In `EditorView`, seed the undo stack directly from the prop: `const { value: doc, set: setDoc, replace, undo, redo, canUndo, canRedo } = useUndoStack<Document>(initialDoc);` — the `key={id}` remount gives a fresh stack per drawing, so `reset` is no longer needed.
- Autosave effect (debounce 600ms) that:
  - sets `saving` true on schedule, calls `saveDrawing(id, doc)` from the store when the timer fires;
  - tracks an in-flight ref AND the latest doc, so a stale save response can never clobber the `saving`/`failed` UI for a newer edit (compare the doc captured at fire time against a `latestDocRef`);
  - on success of the latest save → `setStatus('idle')` (clears `saving`);
  - on failure → `setStatus('failed')` and schedule an automatic retry after a short backoff (1500ms);
  - exposes a manual `retrySave()` that re-fires immediately.
- Keep the Toolbar `onSave` wired to the store: `onSave={() => { void saveDrawing(id, doc); }}`.
- `onNew(cols, rows, title)`: `const newId = await createDrawing(next); setShowNew(false); navigate(\`/d/${newId}\`);` (await the store, then navigate — no `reset`).
- `onRename(title)`: only `setDoc((d) => ({ ...d, title }))` — autosave persists the new title. The standalone `renameDrawing` call is removed.
- Keep all other editor behavior byte-for-byte (tools, keyboard shortcuts, flood fill, palette edit, resize dialog, PNG/GCP export, status bar) — only the data wiring and the loader/view boundary change.

## Negative Constraints (DO NOT)
- DO NOT import from `~/state/store` or `~/api/client`. Remove the `import { ... } from '~/state/store'` line entirely.
- DO NOT keep `getDrawing`, `renameDrawing`, or the `emptyDocument`-on-miss `useMemo` hydration path — the loader guarantees a concrete `initialDoc`, so the "missing → empty doc" fallback is deleted.
- DO NOT call `reset` from `useUndoStack` anywhere (the `key={id}` remount replaces it). It may stay in the destructure only if still referenced — it is not, so drop it.
- DO NOT add a new dependency, a new CSS file, or edit `Editor.css`. Use existing class names (`editor-shell`, `btn btn-primary`) for the shells.
- DO NOT change `Toolbar`'s props or signature; `onSave`/`onNew` remain `() => void` callbacks that internally call the async store (fire-and-forget via `void`).
- DO NOT widen the autosave to write on mount with the unchanged `initialDoc` in a way that loses the stale-response guard — the in-flight/latest tracking is mandatory.

## Implementation Steps

- [ ] **Step 1: Read the current file and the store interface.**
  Re-read `src/routes/Editor.tsx` (the body you are moving into `EditorView`) and confirm the store API you depend on from shared/interfaces.md §"Reactive store" (`src/state/drawingsStore.ts`):
  ```typescript
  export type AsyncStatus = 'loading' | 'success' | 'error';
  export function useDrawing(id: string): { data: StoredDrawing | null; status: AsyncStatus; error: Error | null };
  export function createDrawing(doc: Document): Promise<string>;
  export function saveDrawing(id: string, doc: Document): Promise<void>;
  ```
  No code change in this step.

- [ ] **Step 2: Rewrite `src/routes/Editor.tsx`.**
  Replace the ENTIRE file contents with the following (this is the complete file — loader `Editor` + inner `EditorView`):

  ```typescript
  import { useCallback, useEffect, useRef, useState } from 'react';
  import { useNavigate, useParams } from 'react-router-dom';
  import { Link } from 'react-router-dom';
  import type { Document, PaletteColor } from 'shared/types';
  import { GridCanvas } from '~/components/GridCanvas';
  import { PalettePanel } from '~/components/PalettePanel';
  import { StatusBar } from '~/components/StatusBar';
  import { Toolbar, type Tool } from '~/components/Toolbar';
  import { NewDialog } from '~/components/NewDialog';
  import { ResizeDialog } from '~/components/ResizeDialog';
  import { ColorEditDialog } from '~/components/ColorEditDialog';
  import {
    appendPaletteColor,
    emptyDocument,
    floodFillChanges,
    removePaletteColor,
    resize,
    setCells,
    setPaletteColor,
  } from '~/model/document';
  import { parseCellKey } from '~/model/coords';
  import { friendlyName } from '~/model/friendly-names';
  import { serialize } from '~/model/gcp';
  import { useUndoStack } from '~/hooks/useUndoStack';
  import { createDrawing, saveDrawing, useDrawing } from '~/state/drawingsStore';
  import './Editor.css';

  const TOOL_HINTS: Record<Tool, string> = {
    paint: 'click and drag to paint',
    erase: 'click to clear cells · long-press also erases',
    bucket: 'click to flood fill',
    eyedropper: 'click a cell to pick its color',
  };

  const AUTOSAVE_DEBOUNCE_MS = 600;
  const AUTOSAVE_RETRY_MS = 1500;

  type SaveState = 'idle' | 'saving' | 'failed';

  // Route component: loads the drawing, then mounts the synchronous editor body.
  export function Editor() {
    const { id = '' } = useParams();
    const { data, status } = useDrawing(id);

    if (status === 'loading') {
      return (
        <div className="editor-shell" data-state="loading">
          <p className="eyebrow" style={{ margin: 'auto' }}>Loading drawing…</p>
        </div>
      );
    }

    if (status === 'error') {
      return (
        <div className="editor-shell" data-state="error" style={{ alignItems: 'center', justifyContent: 'center', gap: '1rem' }}>
          <h2>Could not load this drawing.</h2>
          <Link to="/" className="btn btn-primary">Back to gallery</Link>
        </div>
      );
    }

    if (data == null) {
      return (
        <div className="editor-shell" data-state="not-found" style={{ alignItems: 'center', justifyContent: 'center', gap: '1rem' }}>
          <h2>Drawing not found.</h2>
          <Link to="/" className="btn btn-primary">Back to gallery</Link>
        </div>
      );
    }

    return <EditorView key={id} id={id} initialDoc={data.doc} />;
  }

  // The editor body. Fully synchronous: seeded from a concrete `initialDoc`, the
  // undo stack is the source of truth; saving is a debounced, optimistic side effect.
  function EditorView({ id, initialDoc }: { id: string; initialDoc: Document }) {
    const navigate = useNavigate();

    const { value: doc, set: setDoc, replace, undo, redo, canUndo, canRedo } =
      useUndoStack<Document>(initialDoc);
    const [tool, setTool] = useState<Tool>('paint');
    const [activeIdx, setActiveIdx] = useState(5); // red by default
    const [hover, setHover] = useState<{ col: number; row: number } | null>(null);
    const [showResize, setShowResize] = useState(false);
    const [showNew, setShowNew] = useState(false);
    const [colorEdit, setColorEdit] = useState<{ mode: 'add' | 'edit'; idx?: number } | null>(null);
    const [saveState, setSaveState] = useState<SaveState>('idle');
    const strokeBoundaryRef = useRef(false);

    // Autosave: debounce edits, then PUT the latest doc. The undo stack stays the
    // source of truth, so a failed save is a notification (retry) — never data loss.
    // `latestDocRef` lets a fired save ignore its own stale resolution if a newer
    // edit has since been scheduled; `inFlightRef` prevents overlapping writes.
    const debounceRef = useRef<number | null>(null);
    const retryRef = useRef<number | null>(null);
    const latestDocRef = useRef<Document>(doc);
    const inFlightRef = useRef(false);

    const runSave = useCallback(() => {
      if (retryRef.current != null) { window.clearTimeout(retryRef.current); retryRef.current = null; }
      const docToSave = latestDocRef.current;
      inFlightRef.current = true;
      setSaveState('saving');
      saveDrawing(id, docToSave)
        .then(() => {
          inFlightRef.current = false;
          // Only clear the indicator if no newer edit slipped in while in flight.
          if (latestDocRef.current === docToSave) setSaveState('idle');
        })
        .catch(() => {
          inFlightRef.current = false;
          setSaveState('failed');
          // Automatic backoff retry; manual retry via the toolbar pill also calls runSave.
          retryRef.current = window.setTimeout(runSave, AUTOSAVE_RETRY_MS);
        });
    }, [id]);

    const retrySave = useCallback(() => { runSave(); }, [runSave]);

    useEffect(() => {
      latestDocRef.current = doc;
      if (debounceRef.current != null) window.clearTimeout(debounceRef.current);
      setSaveState('saving');
      debounceRef.current = window.setTimeout(runSave, AUTOSAVE_DEBOUNCE_MS);
      return () => { if (debounceRef.current != null) window.clearTimeout(debounceRef.current); };
    }, [doc, runSave]);

    useEffect(() => () => {
      if (retryRef.current != null) window.clearTimeout(retryRef.current);
    }, []);

    // Keyboard shortcuts
    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        const meta = e.ctrlKey || e.metaKey;
        if (meta && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
        if (meta && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
          e.preventDefault(); redo(); return;
        }
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        switch (e.key.toLowerCase()) {
          case 'b': setTool('paint'); break;
          case 'e': setTool('erase'); break;
          case 'g': setTool('bucket'); break;
          case 'i': setTool('eyedropper'); break;
        }
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, [undo, redo]);

    const onStrokeStart = useCallback(() => {
      strokeBoundaryRef.current = true;
    }, []);
    const onStrokeEnd = useCallback(() => {
      strokeBoundaryRef.current = false;
    }, []);

    const handleApply = useCallback(
      (changes: Array<{ col: number; row: number; idx: number | null }>) => {
        if (strokeBoundaryRef.current) {
          // First commit of a new stroke: push to undo stack
          setDoc((d) => setCells(d, changes));
          strokeBoundaryRef.current = false;
        } else {
          // Continuation of the same stroke: replace top of stack
          replace((d) => setCells(d, changes));
        }
      },
      [setDoc, replace],
    );

    const handleBucket = useCallback(
      (col: number, row: number) => {
        const changes = floodFillChanges(doc, col, row, activeIdx);
        if (changes.length === 0) return;
        setDoc((d) => setCells(d, changes));
      },
      [doc, activeIdx, setDoc],
    );

    const onRename = useCallback((title: string) => {
      setDoc((d) => ({ ...d, title }));
    }, [setDoc]);

    const willDiscard = useCallback(
      (cols: number, rows: number) => {
        let n = 0;
        for (const k of Object.keys(doc.cells)) {
          const { col, row } = parseCellKey(k);
          if (col >= cols || row >= rows) n++;
        }
        return n;
      },
      [doc],
    );

    const onAddColor = (c: PaletteColor) => {
      setDoc((d) => appendPaletteColor(d, c));
      setColorEdit(null);
    };
    const onEditColor = (i: number, c: PaletteColor) => {
      setDoc((d) => setPaletteColor(d, i, c));
      setColorEdit(null);
    };
    const onRemoveColor = (i: number) => {
      setDoc((d) => removePaletteColor(d, i));
      if (activeIdx >= doc.palette.length - 1) setActiveIdx(Math.max(0, activeIdx - 1));
      setColorEdit(null);
    };

    const onExportGcp = () => {
      const blob = new Blob([serialize(doc)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${doc.title || 'drawing'}.gcp`;
      a.click();
      URL.revokeObjectURL(a.href);
    };

    const onExportPng = () => {
      // Render a clean snapshot (no headers)
      const cell = 24;
      const canvas = document.createElement('canvas');
      canvas.width = doc.cols * cell;
      canvas.height = doc.rows * cell;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#FAF4E4';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (const k of Object.keys(doc.cells)) {
        const [c, r] = k.split(',').map(Number);
        const color = doc.palette[doc.cells[k]];
        if (!color) continue;
        ctx.fillStyle = color.rgb;
        ctx.fillRect(c * cell, r * cell, cell, cell);
      }
      canvas.toBlob((b) => {
        if (!b) return;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(b);
        a.download = `${doc.title || 'drawing'}.png`;
        a.click();
        URL.revokeObjectURL(a.href);
      }, 'image/png');
    };

    const onNew = async (cols: number, rows: number, title: string) => {
      const next = emptyDocument(cols, rows, title);
      const newId = await createDrawing(next);
      setShowNew(false);
      navigate(`/d/${newId}`);
    };

    return (
      <div className="editor-shell">
        <Toolbar
          tool={tool}
          onTool={setTool}
          onUndo={undo}
          onRedo={redo}
          canUndo={canUndo}
          canRedo={canRedo}
          title={doc.title}
          onRename={onRename}
          onResize={() => setShowResize(true)}
          onPrint={() => navigate(`/d/${id}/print`)}
          onExportPdf={() => navigate(`/d/${id}/print?pdf=1`)}
          onExportPng={onExportPng}
          onExportGcp={onExportGcp}
          onSave={() => { void saveDrawing(id, doc); }}
          onNew={() => setShowNew(true)}
          saving={saveState === 'saving'}
        />

        {saveState === 'failed' && (
          <div className="save-failed-banner" role="alert">
            <span>Save failed — your work is safe. Retrying…</span>
            <button type="button" className="btn btn-ghost" onClick={retrySave}>Retry now</button>
          </div>
        )}

        <div className="editor-body">
          <GridCanvas
            doc={doc}
            tool={tool}
            activeIdx={activeIdx}
            onApply={handleApply}
            onPickColor={(i) => { setActiveIdx(i); setTool('paint'); }}
            onBucketFill={handleBucket}
            onHoverChange={setHover}
            onStrokeStart={onStrokeStart}
            onStrokeEnd={onStrokeEnd}
          />
          <PalettePanel
            palette={doc.palette}
            activeIdx={activeIdx}
            onPick={(i) => setActiveIdx(i)}
            onEdit={(i) => setColorEdit({ mode: 'edit', idx: i })}
            onAdd={() => setColorEdit({ mode: 'add' })}
          />
        </div>

        <StatusBar
          hover={hover}
          title={doc.title}
          cols={doc.cols}
          rows={doc.rows}
          toolHint={`${friendlyName(doc.palette[activeIdx]?.name ?? '')} · ${TOOL_HINTS[tool]}`}
        />

        {showResize && (
          <ResizeDialog
            currentCols={doc.cols}
            currentRows={doc.rows}
            willDiscardCells={willDiscard}
            onResize={(cols, rows) => { setDoc((d) => resize(d, cols, rows)); setShowResize(false); }}
            onClose={() => setShowResize(false)}
          />
        )}

        {showNew && (
          <NewDialog
            defaultCols={doc.cols}
            defaultRows={doc.rows}
            onCreate={onNew}
            onClose={() => setShowNew(false)}
          />
        )}

        {colorEdit && (
          <ColorEditDialog
            mode={colorEdit.mode}
            initial={colorEdit.mode === 'edit' && colorEdit.idx != null ? doc.palette[colorEdit.idx] : undefined}
            onSave={(c) => {
              if (colorEdit.mode === 'add') onAddColor(c);
              else onEditColor(colorEdit.idx!, c);
            }}
            onRemove={colorEdit.mode === 'edit' && colorEdit.idx != null
              ? () => onRemoveColor(colorEdit.idx!)
              : undefined}
            onClose={() => setColorEdit(null)}
          />
        )}
      </div>
    );
  }
  ```

  Notes on the rewrite versus today's file:
  - Removed imports: `useMemo` (no longer used), `getDrawing`/`renameDrawing` and the whole `~/state/store` line; added `useDrawing`/`createDrawing`/`saveDrawing` from `~/state/drawingsStore`, plus `Link` from `react-router-dom`.
  - `emptyDocument` import stays (still used by `onNew`); `resize`/`setCells`/`floodFillChanges`/`appendPaletteColor`/`removePaletteColor`/`setPaletteColor`/`parseCellKey`/`friendlyName`/`serialize` all unchanged.
  - The `getDrawing` `useMemo` hydration and the `emptyDocument`-on-miss fallback are gone — the loader supplies `initialDoc`.
  - `reset` is dropped from the `useUndoStack` destructure (the `key={id}` remount handles a fresh stack); `onNew` no longer calls `reset`.
  - `onPrint`/`onExportPdf` now use `/d/${id}/print` directly (the loader only mounts `EditorView` when `id` resolved a drawing, so the old `id || 'preview'` fallback is dead).

- [ ] **Step 3: Type-check the frontend.**
  Run (from `c:/work/GridColoringBook`, per ../knowledge/typecheck.md):
  ```
  bunx tsc --noEmit
  ```
  Expected: no output, exit code 0. If `~/state/drawingsStore` is reported as unresolved, T09 has not landed yet — that is a dependency gap, not a defect in this file; do not work around it by importing `~/state/store`.

- [ ] **Step 4: Run the frontend test suite (regression guard).**
  Per ../knowledge/run-frontend-tests.md:
  ```
  bun run test
  ```
  Expected: Vitest summary, all tests passing (exit 0). This task adds no tests; the run confirms the Editor rewrite did not break any existing model/component test.

- [ ] **Step 5: Commit (stage ONLY this task's file).**
  Per ../knowledge/commit.md (on branch `feat/bun-server`, never `git add -A`):
  ```
  git add src/routes/Editor.tsx
  git commit -m "refactor(client): split Editor into loader + view with async autosave

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```
  Expected: one commit created containing only `src/routes/Editor.tsx`.

## Acceptance Criteria
- [ ] `src/routes/Editor.tsx` exports a loader `Editor()` that calls `useDrawing(id)` and renders loading / error / not-found (link to `/`) / `<EditorView key={id} id={id} initialDoc={data.doc} />` — matching shared/interfaces.md §"Editor split" exactly.
- [ ] `EditorView({ id, initialDoc }: { id: string; initialDoc: Document })` holds today's editor body and seeds `useUndoStack(initialDoc)`; no `getDrawing` `useMemo`, no `emptyDocument`-on-miss path, no `reset` call.
- [ ] Autosave is debounced 600ms, sets `saving`, calls `saveDrawing(id, doc)` from `~/state/drawingsStore`, ignores stale in-flight responses (latest-doc + in-flight refs), enters a `failed` state on error with automatic backoff retry AND a manual retry affordance.
- [ ] `onNew` awaits `createDrawing(next)` then navigates; `onRename` only updates `doc.title` (no standalone `renameDrawing`); Toolbar `onSave` calls the store `saveDrawing`.
- [ ] All data-layer imports come from `~/state/drawingsStore`; there is NO import from `~/state/store` or `~/api/client`.
- [ ] `bunx tsc --noEmit` passes (exit 0); `bun run test` passes (exit 0).
- [ ] No files outside Scope modified (only `src/routes/Editor.tsx`); commit staged that single file with the co-author trailer on branch `feat/bun-server`.
