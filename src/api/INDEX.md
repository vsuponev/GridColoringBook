# src/api/

## Purpose
The browser's HTTP boundary: the only module that knows the server exists. A thin typed
`fetch` wrapper over the REST `/api` that the [[server]] exposes. Everything above it consumes
the reactive [[state]] layer (`drawingsStore`), not this module directly — the one exception is
`GalleryCard`, which calls `getDrawing` for on-demand thumbnails.

## Key abstractions
- **`client.ts`** — async CRUD over relative `/api` URLs:
  - `listDrawings(): Promise<DrawingMeta[]>`
  - `getDrawing(id): Promise<StoredDrawing | null>` (null on 404 — the one non-throwing case)
  - `createDrawing(doc): Promise<{ id; updatedAt }>`
  - `saveDrawing(id, doc): Promise<{ updatedAt }>`
  - `deleteDrawing(id): Promise<void>`
  - `ApiError extends Error { status }` — thrown on any non-2xx (except `getDrawing`'s 404).
  - Auth token helpers: `getAuthToken` / `setAuthToken` / `clearAuthToken` (localStorage key
    `gcb:token`). A `Bearer` token is injected when present.

## Concurrency model
Stateless request functions; each call is an independent `fetch`. No client-side caching or
dedup lives here — that is the [[state]] layer's job (`useDrawings`/`useDrawing` + the
invalidation bus). Concurrent calls are fine; ordering is the caller's concern.

## Resource lifecycle
No long-lived resources. The only persisted state is the auth token in `localStorage`. All
`window`/`localStorage` access is guarded with `typeof … !== 'undefined'` so the module is safe
to import under Node (Vitest's `node` environment) without a DOM.

## Invariants & gotchas
- **Relative URLs only** (`/api/...`): same-origin in production (the server serves both the API
  and `dist/`), and proxied by Vite's `server.proxy['/api']` in dev — so there is no CORS and no
  base-URL config in either mode.
- **401 handling**: a `401` clears the stored token and dispatches a `window` event
  `gcb:unauthorized` (so the app can reopen the auth modal), then throws `ApiError(…, 401)`.
- **Import rule**: routes/components import from [[state]] (`~/state/drawingsStore`), NOT from
  here — except `GalleryCard`, which may import `getDrawing` for a thumbnail read that must not
  trigger a list refetch.
- Tested with **Vitest** (frontend), stubbing `fetch`/`localStorage`/`window`.

## Dependencies
- [[shared]] — `Document`, `DrawingMeta`, `StoredDrawing`.
- Talks to [[server]] `routes/drawings.ts` over HTTP.
- Wrapped by [[state]] `drawingsStore.ts` (the reactive consumer the UI actually uses).
