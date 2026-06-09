# server/

## Purpose
The Bun-native backend: one process that serves the JSON `/api` and the built static
`dist/` (SPA fallback), persisting every drawing in a single SQLite file. Replaces the
former in-browser `localStorage` store. Runs under **Bun only** (uses `bun:sqlite`,
`Bun.serve`, `Bun.file`); no React/DOM. Built bottom-up: types → config/validate/seed →
db → routes → composition root.

## Key abstractions
- **`config.ts`** — `loadConfig(env?)` → validated `AppConfig` `{ port, dbPath, staticDir,
  authToken }` from `Bun.env` (defaults: port 47174, `./data/gcb.sqlite`, `./dist`, auth off).
  Throws on an invalid port.
- **`validate.ts`** — `validateDocument(input): Document` (zod v4) + `ValidationError`. The
  trust boundary for every incoming `POST`/`PUT` body.
- **`seed.ts`** — `SEED_DOCUMENTS: Document[]` (the 6 sample drawings, relocated from the old
  `src/data/mockDrawings.ts`). Reuses the pure model's `emptyDocument` via `~/model/document`.
- **`db.ts`** — `bun:sqlite` data layer. `openDb(path)` (PRAGMA WAL + `synchronous=NORMAL`,
  migrate, seed-on-empty), `migrate`, `seedIfEmpty`, and CRUD: `listDrawingsMeta`,
  `getDrawingRow`, `insertDrawing`, `updateDrawing`, `deleteDrawingRow`. One table
  `drawings(id, title, updated_at, cols, rows, payload)`; `payload` is the canonical `.gcp`
  JSON, `cols`/`rows` denormalised so the list never parses JSON.
- **`auth.ts`** — `checkAuth(req, config)`: optional bearer guard, constant-time compare
  (`timingSafeEqual`); returns a 401 `Response` or `null` (null when `authToken` is unset).
- **`static.ts`** — `serveStatic(req, config)`: serves a file from `staticDir` via `Bun.file`,
  SPA-falls-back to `index.html`, rejects `..` traversal, 404 only when index is absent.
- **`routes/drawings.ts`** — `handleApi(db, req): Promise<Response | null>`. Maps the REST
  contract (GET/POST `/api/drawings`, GET/PUT/DELETE `/api/drawings/:id`) to db calls +
  validation; returns `null` for non-`/api` paths so the caller falls through to static.
- **`index.ts`** — composition root. `createFetchHandler(db, config)`: auth (api only) →
  `handleApi` → `serveStatic`, wrapped in try/catch (`ValidationError`→400, else→500). The
  `import.meta.main` block does `loadConfig` → `openDb` → `Bun.serve` on `0.0.0.0:$GCB_PORT`.

## Concurrency model
Single Bun process, event-loop concurrency. `bun:sqlite` is synchronous, so each request's DB
work runs to completion within its handler — no connection pool, no async DB races. WAL mode
allows concurrent readers with a single writer; writes happen only on a manual save (rare).

## Resource lifecycle
One `Database` is opened at startup (`openDb`) and lives for the process lifetime; there is no
per-request open/close. The DB is a single file at `GCB_DB_PATH` (`:memory:` in tests). WAL
checkpoints on clean shutdown, so copying the file is a complete, consistent backup.

## Invariants & gotchas
- **Validation is the trust boundary**: every `POST`/`PUT` body goes through `validateDocument`
  before touching the DB; failures are `400`, never a 500 or a bad row.
- **`PUT` is update-only** (404 if the id is absent); creation is always `POST` (server mints
  the UUID). The list endpoint returns metadata only and never reads `payload`.
- **Test-runner split**: anything importing `bun:sqlite`/`Bun.*` is tested with `bun test`
  (`bun test server`), using `openDb(':memory:')` — never Vitest, never disk. The pure-model
  suite stays on Vitest.
- **Type-check** with `tsconfig.server.json` (no DOM lib, `bun-types`): `bunx tsc -p
  tsconfig.server.json --noEmit`. It does NOT broadly include `src/model`
  (`src/model/imageImport.ts` is DOM-dependent); the server reaches `document.ts` via import.
- The bound port is `.env`-driven and minted once by `scripts/setup.ts` (random 49152–65535).

## Dependencies
- [[shared]] — `Document`, `DrawingMeta`, `StoredDrawing` (the shared client/server contract).
- [[model]] — `emptyDocument` + canonical palette (reused by `seed.ts` only).
- `zod` (validation), `bun:sqlite` / `Bun.serve` / `Bun.file` (runtime built-ins).
- Consumed by the frontend [[api]] client over HTTP; deployed via `scripts/deploy.ts` + `gcb.service`.
