# Task T21: KB module docs (server/INDEX.md + src/api/INDEX.md)

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md, ../knowledge/commit.md
- Read (style reference, do NOT modify): c:/work/GridColoringBook/src/state/INDEX.md, c:/work/GridColoringBook/src/model/INDEX.md, c:/work/GridColoringBook/shared/INDEX.md
- Read (source of truth for the documented modules): c:/work/GridColoringBook/docs/superpowers/specs/2026-06-09-bun-server-backend-design.md

## Dependencies
- Depends on: T03 (config.ts), T04 (validate.ts), T05 (seed.ts), T06 (db.ts), T07 (auth.ts), T08 (client.ts), T09 (drawingsStore.ts), T10 (static.ts), T11 (routes/drawings.ts), T12 (index.ts) — these are the modules being documented; their public surface MUST match `../shared/interfaces.md` as captured here.
- Depended on by: none

## Scope
**Files:**
- Create: `server/INDEX.md`
- Create: `src/api/INDEX.md`

**BOUNDARY — you MUST NOT modify any files outside this list.** In particular do NOT touch any `.ts`/`.tsx` source, the existing `INDEX.md` files (`shared/`, `src/state/`, `src/model/`, etc.), `CLAUDE.md`, or any other doc. This task adds two new KB files only.

## Positive Constraints (DO)
- Match the existing `INDEX.md` section format exactly, in this order: a top-level `# <dir>` heading, then `## Purpose`, `## Key abstractions`, `## Concurrency model`, `## Resource lifecycle`, `## Invariants & gotchas`, `## Dependencies`.
- Use the `[[wiki-link]]` cross-reference style already used in the repo (e.g. `[[shared]]`, `[[model]]`) when pointing at other modules.
- Describe the modules **as specified in `../shared/interfaces.md`** (the frozen signatures) and the design spec — these are the public surfaces the KB must reflect.
- `server/INDEX.md` must cover every server module: `config.ts`, `validate.ts`, `seed.ts`, `db.ts`, `auth.ts`, `static.ts`, `routes/drawings.ts`, `index.ts`; the foundational-first layering; the `bun:sqlite` single-file lifecycle (WAL, `synchronous=NORMAL`, migrate, seed-on-empty); the validation trust boundary; and the two-test-runner split (`bun test` for server, never Vitest).
- `src/api/INDEX.md` must cover `client.ts`: relative `/api` URLs, the `localStorage` `"gcb:token"` auth token, `ApiError { status }`, the `getDrawing` → `null`-on-404 special case, and the `401` → clear-token + `window` `"gcb:unauthorized"` event flow; and note that `[[drawings-store]]` (`src/state/drawingsStore.ts`) is the reactive consumer and the rule that routes/components import the store, not the client (the GalleryCard thumbnail exception).

## Negative Constraints (DO NOT)
- DO NOT write any code, tests, or `.ts` files — these are documentation files only.
- DO NOT invent APIs that are not in `../shared/interfaces.md` or the spec. Do not list endpoints, env vars, or function names that differ from the frozen interfaces.
- DO NOT modify, rename, or "fix" any existing `INDEX.md` or other file.
- DO NOT run `tsc` without `--noEmit` (see ../knowledge/typecheck.md) — though this task touches no TypeScript, the rule stands.
- DO NOT use `git add -A` / `git add .`; stage only the two files by explicit path.

## Implementation Steps

- [ ] **Step 1: Create `server/INDEX.md`.** Write the file with exactly this content:

```markdown
# server/

## Purpose
The Bun-native backend: one process that serves the JSON drawings API under `/api/*`
and the built React `dist/` (SPA) under `/*`, persisting every drawing in a single
SQLite file. Runs under **Bun only** (`bun:sqlite`, `Bun.serve`, `Bun.file`); no
React, no DOM. Replaces the in-browser [[drawings-store]] stub as the system of
record. Design: `docs/superpowers/specs/2026-06-09-bun-server-backend-design.md`.

## Key abstractions
- **`config.ts`** — `loadConfig(env?)` reads `Bun.env` into a validated `AppConfig`
  (`port`, `dbPath`, `staticDir`, `authToken`). Defaults: port `47174`,
  `./data/gcb.sqlite`, `./dist`, `authToken` `null` (auth off). Throws on an invalid
  port (non-integer / out of `1..65535`) or empty paths. No I/O beyond reading env.
- **`validate.ts`** — `validateDocument(input: unknown): Document` and
  `class ValidationError extends Error`. A zod schema mirroring `Document`
  (`version: 1`, bounded `cols`/`rows`, palette `{ name, rgb: "#rrggbb" }`,
  `cells` record `"c,r" -> int`). **This is the server's trust boundary** — every
  `POST`/`PUT` body passes through it before reaching the DB.
- **`seed.ts`** — `SEED_DOCUMENTS: Document[]`, exactly 6 valid sample drawings
  (relocated from the old `src/data/mockDrawings.ts`). Pure data, no logic.
- **`db.ts`** — the only module that speaks SQL. `openDb(path)` opens `bun:sqlite`,
  applies PRAGMAs, runs `migrate()`, then `seedIfEmpty()`. CRUD over the `drawings`
  table: `listDrawingsMeta` (`ORDER BY updated_at DESC`, never reads `payload`),
  `getDrawingRow`, `insertDrawing` (mints `crypto.randomUUID()`), `updateDrawing`
  (`null` if id absent), `deleteDrawingRow` (`false` if id absent). Prepared
  statements throughout; the seed insert runs inside `db.transaction(...)`.
- **`auth.ts`** — `checkAuth(req, config)` returns a `401` `Response` if
  `config.authToken` is set and the request lacks a matching `Authorization: Bearer
  <token>` (constant-time compare via `crypto.timingSafeEqual`); `null` when auth is
  off or the token matches. Pure function of `(req, config)`.
- **`static.ts`** — `serveStatic(req, config)` serves a file from `config.staticDir`
  via `Bun.file`, falling back to `index.html` for unknown non-asset paths (SPA);
  `404` if `index.html` itself is missing.
- **`routes/drawings.ts`** — `handleApi(db, req)` maps `/api/drawings` and
  `/api/drawings/:id` (GET/POST/PUT/DELETE) to `db` calls + `validateDocument`,
  returning a `Response`, or `null` when the path is not an `/api` route (so the
  caller falls through to static serving). Holds no SQL literals.
- **`index.ts`** — composition root. `createFetchHandler(db, config)` returns a
  pure, port-free `(req) => Promise<Response>`: `checkAuth` → `handleApi` →
  `serveStatic`, with a top-level try/catch → `500`. When run as the entrypoint
  (`import.meta.main`): `loadConfig()` → `openDb()` → `Bun.serve({ port, fetch,
  error })` bound to host `0.0.0.0`.

## Concurrency model
Single Bun process; `Bun.serve` handles requests concurrently but `bun:sqlite` is
**synchronous** (`.all()`/`.get()`/`.run()`) — no async DB calls, no connection pool.
WAL mode allows concurrent reads alongside a writer. Writes happen only on a user's
manual save, so contention is negligible.

## Resource lifecycle
One long-lived `Database` opened at startup by `openDb` and passed (DI) into
`createFetchHandler` / `handleApi`; it lives for the process. PRAGMAs
`journal_mode=WAL` + `synchronous=NORMAL` are set once on open. The DB is a single
file at `config.dbPath` (`:memory:` in tests); WAL checkpoints on close, so copying
that one file is a complete backup. No per-request resources beyond the `Bun.file`
handles `static.ts` streams.

## Invariants & gotchas
- **Layered, foundational-first.** `db` knows nothing about HTTP; `routes` knows
  nothing about SQL; `index.ts` is the only place that wires concrete modules
  together. Handlers take a `Database`; `auth`/`static` take an `AppConfig` — this DI
  is what makes each unit testable in isolation.
- **The fetch handler is separated from `Bun.serve`.** `createFetchHandler(db,
  config)` is unit-testable without binding a port; only the `import.meta.main`
  branch calls `Bun.serve`.
- **Two runtimes, two test runners.** Anything importing `bun:sqlite` / `Bun.*` is
  tested with `bun test` (never Vitest — `bun:sqlite` does not exist under Node). The
  pure-model/client suites stay on Vitest. Test the runtime you run under.
- **Validation is the trust boundary.** Only `validateDocument` admits external JSON;
  `db.ts` assumes its input is already a valid `Document`. Never bypass it on a
  `POST`/`PUT`.
- **`cols`/`rows` are denormalized** into their own columns on every write so
  `listDrawingsMeta` never parses `payload` JSON. `payload` stores
  `JSON.stringify(Document)` verbatim → lossless `.gcp` round-trip.
- **Relative imports only** inside `server/`; shared types via
  `import type { … } from '../shared/types'`. The `~` alias is client-only and is not
  defined in `tsconfig.server.json`.
- Static/SPA routes are **never** auth-guarded, so the app can always load and present
  its auth modal even when an API token is required.
- Error response body is always `{ error: string }` (JSON); never leak stack traces.

## Dependencies
- [[shared]] — `Document`, `DrawingMeta`, `StoredDrawing`.
- `bun:sqlite`, `Bun.serve`, `Bun.file`, `Bun.env` (Bun runtime built-ins).
- `zod` (runtime validation in `validate.ts`).
- Consumed by [[api-client]] (`src/api/client.ts`) over HTTP, which the
  [[drawings-store]] wraps.
```

- [ ] **Step 2: Create `src/api/INDEX.md`.** Write the file with exactly this content:

```markdown
# src/api/

## Purpose
The **only** browser module that knows HTTP. A typed async CRUD wrapper over the
server's `/api` drawings endpoints, plus the auth-token plumbing. No React, no store
state — it just turns method calls into `fetch` requests and typed results/errors.
The reactive layer [[drawings-store]] is built on top of it.

## Key abstractions
- **`client.ts`** — async CRUD mirroring the server contract:
  - `listDrawings(): Promise<DrawingMeta[]>`
  - `getDrawing(id): Promise<StoredDrawing | null>` (`null` on `404`)
  - `createDrawing(doc): Promise<{ id; updatedAt }>`
  - `saveDrawing(id, doc): Promise<{ updatedAt }>`
  - `deleteDrawing(id): Promise<void>`
  - `class ApiError extends Error { status: number }` — thrown on any non-2xx
    (except `getDrawing`'s `404`, which resolves to `null`).
  - Auth token helpers backed by `localStorage` key `"gcb:token"`:
    `getAuthToken()`, `setAuthToken(token)`, `clearAuthToken()`.

## Concurrency model
Stateless and async; each call is an independent `fetch`. No shared mutable state
beyond the `localStorage` token. Multiple in-flight requests are fine — sequencing /
staleness handling lives in callers (the editor's autosave; [[drawings-store]]).

## Resource lifecycle
No long-lived resources. The auth token persists in `localStorage` across reloads
until `clearAuthToken()` (or a `401`) removes it. All `window`/`localStorage` access
is guarded so the module is import-safe under a non-DOM test runner.

## Invariants & gotchas
- **Relative URLs only** (`/api/...`) — same-origin in prod (Bun serves both API and
  `dist/`), proxied by Vite in dev. No CORS, no base-URL config.
- Every request injects `Authorization: Bearer <token>` when a token is set.
- **A `401` clears the stored token and dispatches the `window` event
  `"gcb:unauthorized"`** so the app can reopen the auth modal. Listen for that event,
  don't poll.
- `getDrawing` is the one method that swallows a status (`404` → `null`); all other
  non-2xx responses throw `ApiError`.
- **Layering rule:** routes/components import from [[drawings-store]]
  (`~/state/drawingsStore`), **not** from this module directly — the store adds
  reactivity and list invalidation. The one sanctioned exception is `GalleryCard`,
  which calls `getDrawing` here for its on-demand thumbnail fetch (a read that must
  *not* trigger a list refetch).
- Guard `window`/`localStorage` access (test-safety): the module must import cleanly
  under Vitest without a DOM.

## Dependencies
- [[shared]] — `Document`, `DrawingMeta`, `StoredDrawing` (`from 'shared/types'`).
- The Bun [[server]] (`server/`) over HTTP — the API it targets.
- Consumed by [[drawings-store]] (`src/state/drawingsStore.ts`), the reactive layer,
  and (for thumbnails only) `src/components/GalleryCard.tsx`.
```

- [ ] **Step 3: Verify both files exist and are non-empty.** Run:

```
bun --eval "for (const p of ['server/INDEX.md','src/api/INDEX.md']) { const f = Bun.file(p); console.log(p, await f.exists(), (await f.text()).length); }"
```

Expected output (sizes are illustrative; both must report `true` and a length well over `1000`):

```
server/INDEX.md true 3xxx
src/api/INDEX.md true 2xxx
```

(If `bun` is unavailable in the shell, an equivalent `ls server/INDEX.md src/api/INDEX.md` listing both paths is acceptable confirmation.)

- [ ] **Step 4: Commit ONLY this task's two files.** Run (see ../knowledge/commit.md):

```
git add server/INDEX.md src/api/INDEX.md
git commit -m "docs(server): add server/ and src/api/ INDEX.md KB pages

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

Expected: a new commit on `feat/bun-server` listing exactly two files changed
(`2 files changed`), both `create mode` entries.

## Acceptance Criteria
- [ ] `server/INDEX.md` exists, follows the canonical section order (`# server/`, `## Purpose`, `## Key abstractions`, `## Concurrency model`, `## Resource lifecycle`, `## Invariants & gotchas`, `## Dependencies`), and documents every server module (`config`, `validate`, `seed`, `db`, `auth`, `static`, `routes/drawings`, `index`), the layering, the WAL single-file lifecycle, the validation trust boundary, and the two-test-runner split.
- [ ] `src/api/INDEX.md` exists, follows the same canonical section order (`# src/api/`), and documents `client.ts` (relative `/api`, `localStorage` `"gcb:token"`, `ApiError`, `getDrawing` `null`-on-404, `401` → `"gcb:unauthorized"` event), the routes/components-import-the-store rule + GalleryCard exception, and names [[drawings-store]] as the reactive consumer.
- [ ] Every function/type name and behavior described matches `../shared/interfaces.md` exactly (no invented APIs, env vars, or endpoints).
- [ ] No code, tests, or `.ts`/`.tsx` files were created or modified; both new files are pure Markdown.
- [ ] No files outside Scope were modified (the commit shows exactly `server/INDEX.md` and `src/api/INDEX.md`).
- [ ] Commit is on `feat/bun-server`, uses a `docs:` prefix, stages only the two files by explicit path, and ends with the co-author trailer.
