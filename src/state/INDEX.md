# src/state/

## Purpose
The reactive client-side data layer over the server's REST API. Replaces the former
in-browser `localStorage` store (`store.ts`, removed): drawings now live on the server,
and this module is the bridge between the React UI and the HTTP client — fetch + cache +
invalidate, hand-rolled (no external state library).

## Key abstractions
- **`drawingsStore.ts`**
  - **`useDrawings()`** — hook returning `{ data: DrawingMeta[], status, error, refetch }`;
    fetches the gallery list and auto-refetches on list invalidation.
  - **`useDrawing(id)`** — hook returning `{ data: StoredDrawing | null, status, error }`;
    fetches one full drawing (re-fetches when `id` changes).
  - **mutations** — `createDrawing` / `saveDrawing` / `deleteDrawing` / `duplicateDrawing`:
    call the [[api]] client, then `invalidateList()`.
  - **`subscribeList` / `invalidateList`** — a module-level invalidation bus (a `Set` of
    listeners) so the gallery refetches after any write. Mirrors the old store's
    `subscribe` idiom, async.

## Concurrency model
React, single-threaded. Both hooks fetch inside effects guarded by a `cancelled` flag, so a
late-resolving request for a stale `id`/render is dropped. The invalidation bus is
synchronous listener notification; no locks.

## Resource lifecycle
No long-lived resources. Hooks `subscribeList` on mount and unsubscribe on cleanup. The auth
token (in `localStorage`) is owned by the [[api]] client, not here. `src/data/` (the old
`MOCK_DRAWINGS` seed) no longer exists — seed data lives server-side in [[server]] `seed.ts`.

## Invariants & gotchas
- **Routes/components import from this module, not [[api]] directly** — the one exception is
  `GalleryCard`, which reads `getDrawing` for on-demand thumbnails.
- Mutations are **fire-then-invalidate**: they do not optimistically patch hook state; the
  gallery re-fetches the meta list. The Editor's undo stack remains its own source of truth
  (autosave is a side effect, not the data model).

## Dependencies
- [[api]] — the typed HTTP client this layer wraps.
- [[shared]] — `Document`, `DrawingMeta`, `StoredDrawing`.
