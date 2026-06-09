# Architecture

## What we are building
A Bun-native server for Grid Coloring Book that (1) serves the built React `dist/` and (2) persists all
drawings in SQLite, replacing the in-browser `localStorage` store. Plus the client-side rewiring needed to
talk to it. Full design: [`../../../specs/2026-06-09-bun-server-backend-design.md`](../../../specs/2026-06-09-bun-server-backend-design.md).

## Module boundaries
- `shared/` — canonical types shared by client and server (`Document`, `DrawingMeta`, `StoredDrawing`). No runtime logic.
- `server/` — runs under **Bun only** (uses `bun:sqlite`, `Bun.serve`, `Bun.file`). No React/DOM.
  - `config.ts` — env → validated `AppConfig`. No I/O beyond reading env.
  - `validate.ts` — zod schema; the trust boundary for incoming payloads.
  - `seed.ts` — the 6 sample `Document`s (relocated from `src/data/mockDrawings.ts`). Pure data.
  - `db.ts` — `bun:sqlite` connection, schema migration, seed-on-empty, and all SQL. No HTTP.
  - `routes/drawings.ts` — maps HTTP requests to `db` calls + `validate`. Returns `Response`. No SQL literals.
  - `auth.ts` — optional bearer guard. Pure function of `(req, config)`.
  - `static.ts` — serves `dist/` files + SPA fallback via `Bun.file`.
  - `index.ts` — composition root: `loadConfig` → `openDb` → `Bun.serve` wiring auth + api + static.
- `src/api/client.ts` — the ONLY browser module that knows HTTP. Async CRUD over `/api`. No React.
- `src/state/drawingsStore.ts` — hand-rolled reactive layer (hooks + mutations) over `client.ts`. Replaces `store.ts`.
- `src/routes/*`, `src/components/GalleryCard.tsx` — consume the reactive layer; no direct `client.ts` use.
- `scripts/` — Bun scripts for dev orchestration, `.env` setup, and SSH deploy. Run under Bun, never bundled.

## Design decisions (the "why", so tasks don't re-litigate)
- **Layered, foundational-first.** `db` knows nothing about HTTP; `routes` knows nothing about SQL; the
  composition root (`index.ts`) is the only place that wires concrete modules together. This keeps each unit
  independently testable (DI: handlers take a `Database`, auth/static take `AppConfig`).
- **The fetch handler is separated from `Bun.serve`.** `createFetchHandler(db, config)` returns a
  `(req) => Promise<Response>` that is unit-testable without binding a port; `index.ts`'s `main` passes it to
  `Bun.serve`. This is what makes `server/index.test.ts` possible under `bun test`.
- **Two runtimes, two test runners.** Anything importing `bun:sqlite` / `Bun.*` is tested with `bun test`
  (server). Browser/model code is tested with `vitest`. They never mix.
- **Optimistic editor.** The undo stack remains the editor's source of truth; saving is a side effect, so a
  failed save is a notification (retry) — never data loss.
- **Metadata vs payload.** The list endpoint returns `DrawingMeta` (incl. `cols`/`rows`, denormalized DB
  columns) and never reads `payload`; full docs move only via `GET /api/drawings/:id`, gated by the gallery's
  `updatedAt`-keyed thumbnail cache.

## Dev vs prod topology
- **Dev:** Vite `:5173` (React + HMR) proxies `/api` → Bun server `:$GCB_PORT`. Client uses relative `/api`.
- **Prod:** one Bun process serves `/api` + static `dist/` on `:$GCB_PORT`, same-origin. No CORS either way.

## Migration ordering (why the waves look like they do)
The frontend cannot have `store.ts` deleted until all consumers (Gallery/GalleryCard, Editor, Print) are
migrated to the new reactive layer — otherwise the build breaks mid-plan. So: introduce `client.ts` +
`drawingsStore.ts` (new files, build stays green) → migrate each route → delete `store.ts` +
`mockDrawings.ts` last. The server is built bottom-up (config/types → db/validate → routes → composition root)
in parallel with the client-layer introduction.
