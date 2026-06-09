# Task T16: Remove old store

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md (frontend type-check), ../knowledge/run-frontend-tests.md, ../knowledge/commit.md

## Dependencies
- Depends on: T13 (migrates `src/routes/Gallery.tsx` + `src/components/GalleryCard.tsx` off `~/state/store`), T14 (migrates `src/routes/Editor.tsx`), T15 (migrates `src/routes/Print.tsx`)
- Depended on by: none

## Scope
**Files:**
- Delete: `src/state/store.ts`
- Delete: `src/data/mockDrawings.ts`
- Modify: `src/state/INDEX.md`
- (No test file — this is a deletion/docs task; the verification is a clean repo-wide grep + the existing `bunx tsc --noEmit` and `bun run test` gates.)

**BOUNDARY — you MUST NOT modify any files outside this list.** In particular, do NOT touch `src/routes/Gallery.tsx`, `src/routes/Editor.tsx`, `src/routes/Print.tsx`, `src/components/GalleryCard.tsx` (owned by T13/T14/T15), `src/api/client.ts`, `src/state/drawingsStore.ts` (owned by T08/T09), `src/INDEX.md`, `CLAUDE.md`, or any `docs/kb/*`. If a grep in Step 1 finds a live importer of `~/state/store` or `~/data/mockDrawings` in source, STOP — a prerequisite migration (T13/T14/T15) is incomplete; do not "fix" it here.

## Positive Constraints (DO)
- DO confirm, by grep over `src/`, that no source module imports `~/state/store` or `~/data/mockDrawings` before deleting anything.
- DO use `git rm` to delete the two files so the deletion is staged for commit.
- DO rewrite `src/state/INDEX.md` to describe the new server-backed async layer: the `drawingsStore.ts` reactive layer (`useDrawings`/`useDrawing` hooks, the `createDrawing`/`saveDrawing`/`deleteDrawing`/`duplicateDrawing` mutations, and the module-level subscribe/invalidate bus), and that it wraps `~/api/client` (the only HTTP module). Replace all `localStorage` singleton / `MOCK_DRAWINGS` / `useStore`/`subscribe` prose.
- DO note in the INDEX that routes/components import ONLY from `~/state/drawingsStore`, with the single documented exception that `GalleryCard` imports `getDrawing` from `~/api/client` for thumbnails.
- DO verify both gates pass after the change: `bunx tsc --noEmit` (frontend) and `bun run test`.

## Negative Constraints (DO NOT)
- DO NOT modify, recreate, or re-export anything from `store.ts` / `mockDrawings.ts` — they are gone.
- DO NOT add a compatibility shim or re-export `useStore`/`subscribe`/`renameDrawing` anywhere.
- DO NOT run `tsc` without `--noEmit` (emitting `.js` shadows breaks Vite — see `docs/kb/GOTCHAS.md`).
- DO NOT `git add -A` / `git add .` — there is unrelated in-flight work in the tree (KB `INDEX.md` files, `CLAUDE.md` edits). Stage only this task's three paths by explicit path.
- DO NOT document `client.ts` internals here (its dedicated `src/api/INDEX.md` is produced by T21); only reference it.

## Implementation Steps

- [ ] **Step 1: Confirm no source importers of the doomed modules remain.**
  Run a grep over the `src/` tree for any import of the two modules. This is the precondition check that T13/T14/T15 are done.

  Command (PowerShell or Bash both work via the ripgrep-backed Grep tool; if running in a shell use `bunx`-independent ripgrep):
  ```
  rg -n "~/state/store|~/data/mockDrawings" src
  ```
  Expected output: **no matches** (ripgrep prints nothing and exits 1 when there are no matches). If any `src/**.ts`/`.tsx` line is printed, STOP — a prerequisite migration is incomplete; do not edit the importer (it is outside this task's Scope).

  > Note: hits inside `docs/`, `CLAUDE.md`, or the spec are expected and irrelevant — those are documentation references, not imports. Only matches under `src/` block this task.

- [ ] **Step 2: Delete both source files with `git rm` (stages the deletion).**
  ```
  git rm src/state/store.ts src/data/mockDrawings.ts
  ```
  Expected output:
  ```
  rm 'src/state/store.ts'
  rm 'src/data/mockDrawings.ts'
  ```
  This removes the working-tree files and stages their deletion. `src/data/` is now empty; leave it (git does not track empty dirs, so nothing further to do — do NOT create a placeholder).

- [ ] **Step 3: Rewrite `src/state/INDEX.md` to describe the new async, server-backed layer.**
  Replace the entire file contents with:

  ```markdown
  # src/state/

  ## Purpose
  The client-side reactive data layer over the server's `/api/drawings` REST endpoints.
  Drawings are persisted by the Bun server in SQLite; this layer fetches, caches, and
  invalidates that data for the React UI. It replaces the former in-browser
  `localStorage` store — there is no client-side seed data anymore (the 6 samples now
  live server-side in `server/seed.ts` and are inserted on first run).

  ## Key abstractions
  - **`drawingsStore.ts`** — the hand-rolled reactive layer. It wraps the HTTP client
    (`~/api/client`) and adds React bindings plus a list-invalidation bus:
    - `useDrawings()` → `{ data: DrawingMeta[]; status; error; refetch }` — subscribes to
      list invalidations and refetches the metadata list. Used by the Gallery.
    - `useDrawing(id)` → `{ data: StoredDrawing | null; status; error }` — fetches one
      full drawing once per `id` (and on `id` change). Used by the Editor loader and Print.
    - Mutations — `createDrawing(doc)`, `saveDrawing(id, doc)`, `deleteDrawing(id)`,
      `duplicateDrawing(id)` — call `~/api/client`, then invalidate the list so
      `useDrawings` refetches. `AsyncStatus = 'loading' | 'success' | 'error'`.
    - A module-level subscribe/invalidate bus drives `useDrawings` and is independent of
      the hooks, so it can be exercised directly in tests.
  - **`~/api/client`** (lives in `src/api/`, documented in `src/api/INDEX.md`) — the ONLY
    browser module that performs HTTP. `drawingsStore.ts` is the only consumer; UI code
    does not import it directly (one documented exception below).

  ## Concurrency model
  Async over `fetch`. Hooks hold React state and re-render on resolution or on an
  invalidation tick. In-flight `useDrawing` fetches resolve into component state; stale
  responses for a superseded `id` are ignored. The Editor's autosave is optimistic — the
  undo stack stays the source of truth, so a failed save is a notification, never data loss.

  ## Resource lifecycle
  No singletons persisted to disk. `useDrawings` subscribes to the invalidation bus on
  mount and unsubscribes on cleanup. `useDrawing` refetches when `id` changes. No
  `localStorage` state (the API auth token is the client's only `localStorage` key, owned
  by `~/api/client`).

  ## Invariants & gotchas
  - **Routes/components import ONLY from `~/state/drawingsStore`, never from `~/api/client`.**
    The single documented exception: `GalleryCard` imports `getDrawing` from `~/api/client`
    for on-demand thumbnail loading — a pure read that must NOT invalidate or trigger a list
    refetch.
  - Mutations resolve only after the server confirms; the list is invalidated afterward so
    every open `useDrawings` consumer re-fetches fresh metadata.
  - `Document` values are immutable — pass new references produced by [[model]] helpers.

  ## Dependencies
  - [[shared]] — `Document`, `DrawingMeta`, `StoredDrawing`.
  - `~/api/client` — the HTTP transport (see `src/api/INDEX.md`).
  - [[model]] — `Document` helpers used by callers building docs to save.
  ```

- [ ] **Step 4: Verify the frontend type-check passes (no dangling imports, INDEX is docs-only).**
  From the project root run:
  ```
  bunx tsc --noEmit
  ```
  Expected: no output, exit 0. (If `tsc` reports `Cannot find module '~/state/store'` or `'~/data/mockDrawings'`, a prerequisite migration was not actually complete — see Step 1; this is NOT something to patch in this task.)

- [ ] **Step 5: Verify the frontend/model test suite still passes.**
  ```
  bun run test
  ```
  Expected: the Vitest summary with all test files passing and exit 0 (this includes `src/api/client.test.ts` and `src/state/drawingsStore.test.ts` from T08/T09, plus the existing model/render suites). No suite should reference the deleted modules.

- [ ] **Step 6: Commit exactly this task's three paths (deletions + INDEX edit).**
  ```
  git add src/state/store.ts src/data/mockDrawings.ts src/state/INDEX.md
  git commit -m "refactor(client): remove localStorage store; document server-backed state layer

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```
  > `git add <deleted path>` stages a deletion (equivalent to the earlier `git rm`); listing all three paths explicitly keeps the commit scoped. Do NOT use `git add -A`. The work is on the `feat/bun-server` branch — confirm with `git rev-parse --abbrev-ref HEAD` before committing if unsure; do NOT commit to `master`.

## Acceptance Criteria
- [ ] `src/state/store.ts` and `src/data/mockDrawings.ts` no longer exist in the working tree and their deletions are staged/committed.
- [ ] `rg -n "~/state/store|~/data/mockDrawings" src` returns no matches (no source importer remains).
- [ ] `src/state/INDEX.md` describes the server-backed async layer (`drawingsStore.ts` hooks + mutations + invalidate bus, wrapping `~/api/client`) and contains no remaining `localStorage` singleton / `MOCK_DRAWINGS` / `useStore` / `subscribe` prose.
- [ ] `src/state/INDEX.md` records the "import only from `~/state/drawingsStore`" rule and the `GalleryCard` → `~/api/client` `getDrawing` thumbnail exception.
- [ ] `bunx tsc --noEmit` passes (exit 0, no output).
- [ ] `bun run test` passes (exit 0, all suites green).
- [ ] No `~/state/store` or `~/data/mockDrawings` compatibility shim / re-export was introduced anywhere.
- [ ] Matches shared/interfaces.md exactly (this task changes no public signatures; it only removes the legacy module the interfaces mark as `Replaces: src/state/store.ts (deleted in T16)`).
- [ ] No files outside Scope modified (only `src/state/store.ts`, `src/data/mockDrawings.ts`, `src/state/INDEX.md`).
- [ ] Commit staged only this task's three paths (no `git add -A`), on `feat/bun-server`, with the co-author trailer.
