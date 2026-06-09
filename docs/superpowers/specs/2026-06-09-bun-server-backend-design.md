# Grid Coloring Book — Bun Server & Server-Side Persistence

**Date:** 2026-06-09
**Status:** Approved (design)
**Supersedes:** the backend portions of [`2026-05-20-grid-coloring-book-design.md`](2026-05-20-grid-coloring-book-design.md) —
specifically the §2 *Backend/Storage/Deployment/Runtime* rows, the §3 architecture (Node + Fastify),
§9 deployment (Docker), and the §11 backend-testing bullet. The frontend, data model, `.gcp`
format (§4), tools (§6), and UX direction (§15) of the original spec are unchanged and remain canonical.

---

## 1. Context & decision

The original spec stubbed the backend with an in-browser store ([`src/state/store.ts`](../../../src/state/store.ts))
persisting to `localStorage`, and planned a future **Fastify + `better-sqlite3` + Node 22 + Docker** server.
We are now building that server. The goals change too: the app must **serve itself** and **store all
drawings server-side** — `localStorage` is no longer the system of record.

Rather than build the planned Node stack, we build the server **Bun-native**, because the target lands
squarely on Bun's differentiated strengths and removes three friction sources the original choices were
partly defending against:

| Original (spec) | Bun-native (this design) | Why |
|---|---|---|
| Fastify | `Bun.serve` | Built-in routing + JSON + static serving; zero framework dep |
| `better-sqlite3` (native addon) | `bun:sqlite` (built-in) | No `node-gyp`/ARM native build; API-compatible, faster |
| Node 22 + Docker image | `bun build --compile` single binary + systemd | No runtime install, no container; one file to ship |

**Deploy target confirmed** (over SSH, 2026-06-09): `raspberrypi.local` is a **Raspberry Pi 4 Model B,
4 GB RAM, `aarch64`, Debian 12 (bookworm), glibc 2.36**, with no Bun/Node/Docker installed. Bun's
`linux-arm64` (glibc) build runs here natively. **This is the hard gate** — Bun has no 32-bit ARM build —
and it passed.

### Scope decisions taken during brainstorming
- **Existing data:** *seed with samples, ignore old.* On first boot the DB is seeded with the 6 built-in
  sample drawings; per-browser `localStorage` drawings are not migrated. (`.gcp` import remains the manual path.)
- **Server stack:** Bun-native (above).
- **Client server-state layer:** a hand-rolled async store mirroring the existing `subscribe`/`useStore`
  idiom — no TanStack Query / SWR dependency. The data needs (one list + per-id reads, manual saves) make
  this the KISS/YAGNI fit and keep the codebase on a single state idiom.

## 2. Goals / non-goals

**Goals**
- One Bun process serves the JSON API **and** the built `dist/` (replaces `vite preview` in prod).
- All drawings persist in a single SQLite file on the Pi; cross-device by construction.
- Lossless `.gcp` round-trip preserved: the canonical `Document` is stored verbatim.
- Deploy as one cross-compiled binary + `dist/`, run under systemd, survive reboots.
- Port is `.env`-controlled and "random enough" (un-guessable, but stable across reboots).

**Non-goals (unchanged from original §12)**
- No accounts, no real-time collaboration, no offline/PWA, no TLS in v1 (LAN; optional reverse proxy
  is the user's own concern). No migration of old `localStorage` drawings.

## 3. Architecture & topology

```
PROD (Raspberry Pi 4, aarch64)                 DEV (Windows dev box)
┌───────────────────────────────┐             ┌──────────────────────────────┐
│  one Bun process (systemd)     │             │  Vite dev server :5173        │
│  Bun.serve  :$GCB_PORT         │             │   └ proxy /api ──┐            │
│   ├ /api/*   → drawings CRUD   │             │                  ▼            │
│   └ /*       → dist/ (SPA)     │             │  bun --watch server :$GCB_PORT │
│  bun:sqlite → $GCB_DB_PATH     │             │   └ bun:sqlite → ./data/...    │
└───────────────────────────────┘             └──────────────────────────────┘
   ▲ HTTP (LAN), relative /api          browser uses relative /api in both →
   tablet / laptop / phone              same-origin in prod, proxied in dev (no CORS)
```

The client always fetches **relative** `/api/...` URLs: same-origin in prod (Bun serves both), proxied by
Vite in dev. No CORS configuration is needed in either mode.

### Repo layout (new `server/` tree; `shared/types.ts` reused both sides)

```
server/
  index.ts        # Bun.serve bootstrap: route table, static fallback, auth guard, error hook, listen
  db.ts           # bun:sqlite open + PRAGMAs + migrate + seed-on-empty
  routes/drawings.ts  # CRUD handlers — (db, req) -> Response
  static.ts       # serve $GCB_STATIC_DIR via Bun.file + SPA fallback
  config.ts       # read + validate env
  auth.ts         # optional constant-time bearer guard
  validate.ts     # zod schema mirroring Document
  seed.ts         # the 6 sample Documents (relocated from src/data/mockDrawings.ts)
scripts/
  setup.ts        # one-time: generate .env (random GCB_PORT, optional GCB_AUTH_TOKEN)
  dev.ts          # spawn Vite + bun --watch server together (Bun.spawn)
  deploy.ts       # Bun.$ over SSH: scp binary + dist/ (+ .env on first install only), systemctl restart
src/api/client.ts # NEW typed async fetch wrapper (the only HTTP-aware client module)
src/state/        # store.ts replaced by an async reactive store (hooks below)
shared/types.ts   # Document (existing) + DrawingMeta + StoredDrawing (moved here)
tsconfig.server.json  # Bun types (bun-types), NO DOM lib
gcb.service       # systemd unit (committed; installed to the Pi)
.env.example      # documents GCB_PORT / GCB_DB_PATH / GCB_STATIC_DIR / GCB_AUTH_TOKEN
```

### Tooling shift
- Adopt **`bun` as package manager + script runner** repo-wide. `bun install` migrates
  `package-lock.json` → text `bun.lock` (then delete `package-lock.json`). Vite/Vitest stay, invoked via `bun run`.
- New deps: `zod` (runtime), `bun-types` (dev).
- A separate **`tsconfig.server.json`** for `server/` + `scripts/`: includes `bun-types`, excludes the
  `DOM` lib (no `window`/`localStorage` server-side). The existing `tsconfig.json` keeps owning `src/`.
- `package.json` scripts:
  - `dev` → `bun scripts/dev.ts` (Vite 5173 + `bun --watch server/index.ts`)
  - `build` → `tsc --noEmit && vite build` (unchanged; frontend → `dist/`)
  - `start` → `bun server/index.ts` (prod server; serves `dist/` + `/api`)
  - `compile` → `bun build server/index.ts --compile --target=bun-linux-arm64 --outfile dist-server/gcb`
  - `setup` → `bun scripts/setup.ts`
  - `deploy` → `bun scripts/deploy.ts`
  - `test` → `vitest run` (frontend/model)
  - `test:server` → `bun test server` (server, needs the Bun runtime for `bun:sqlite`)

> **Why two test runners:** `bun:sqlite` is a Bun built-in that does not exist under Node/Vitest, so any
> test touching the DB must run under `bun test`. The pure-model suite stays on Vitest. The runtime you
> test under must match the runtime you run under.

## 4. Configuration & environment

All config from `Bun.env` (Bun auto-loads `.env` then `.env.local`; no `dotenv`):

| Var | Meaning | Default |
|---|---|---|
| `GCB_PORT` | TCP port to bind (`0.0.0.0`) | `47174` (dev fallback only; prod gets a random value) |
| `GCB_DB_PATH` | SQLite file path | `./data/gcb.sqlite` |
| `GCB_STATIC_DIR` | directory of built frontend | `./dist` |
| `GCB_AUTH_TOKEN` | optional shared bearer token | unset → auth off |

**"Random enough" port:** `scripts/setup.ts` (run once during install) generates a port in the IANA
dynamic range **49152–65535** via `crypto.getRandomValues`, writes it to `.env` (on the dev box; shipped to
the Pi once on first deploy and never regenerated), and it stays fixed
thereafter — so each install lands on a different, un-guessable high port, while the URL stays **stable
across reboots** (preserving the bookmark-stability the original `strictPort` cared about). The same script
can mint a `GCB_AUTH_TOKEN`. `config.ts` validates values (port is an integer in range; paths non-empty)
and throws a clear startup error otherwise.

**Hygiene:** add `.env` to `.gitignore` (today only `.env.local` is ignored); commit only `.env.example`.

## 5. HTTP API contract

`Document` is the canonical shape from [`shared/types.ts`](../../../shared/types.ts) (unchanged from original §4).
`DrawingMeta` **already exists** there as `{ id; title; updatedAt; cols; rows }` — `cols`/`rows` let the
gallery card render its size label without fetching the full doc. New shared type:
`StoredDrawing = { id: string; doc: Document; updatedAt: number }` (moved from `src/data/mockDrawings.ts`).

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `GET /api/drawings` | — | `200` `DrawingMeta[]`, sorted `updatedAt` desc | — |
| `POST /api/drawings` | `Document` | `201` `{ id, updatedAt }` (server mints UUID) | `400` invalid |
| `GET /api/drawings/:id` | — | `200` `StoredDrawing` | `404` |
| `PUT /api/drawings/:id` | `Document` | `200` `{ id, updatedAt }` | `400`, `404` |
| `DELETE /api/drawings/:id` | — | `204` | `404` |

- **`PUT` is update-only** (`404` if the id does not exist). Creation is always `POST`; the server owns id
  assignment via `crypto.randomUUID()`.
- The original store's `duplicate` and `rename` are **not** endpoints: duplicate = client `GET`s the source
  then `POST`s a copy; rename = a `PUT` with the new `doc.title`.
- **List returns metadata only** — `SELECT id, title, updated_at, cols, rows … ORDER BY updated_at DESC`,
  never reads `payload`. Full payloads move only via `GET /api/drawings/:id`, on demand. The gallery's thumbnail cache
  (§7 of the original, keyed `gcb:thumb:<id>:<updatedAt>`) means a warm gallery makes zero payload requests.
- Error body is always `{ error: string }`.

## 6. Data layer (`server/db.ts`, `bun:sqlite`)

- **Schema:** `drawings(id TEXT PRIMARY KEY, title TEXT NOT NULL, updated_at INTEGER NOT NULL, cols INTEGER NOT NULL, rows INTEGER NOT NULL, payload TEXT NOT NULL)`.
  `payload` is `JSON.stringify(Document)`, stored verbatim → lossless `.gcp` round-trip; `cols`/`rows` are
  denormalized from the payload on every write so the list query never parses JSON.
- **PRAGMAs:** `journal_mode=WAL`, `synchronous=NORMAL` — durable, concurrent reads, and gentle on the SD
  card (writes occur only on manual save, which is rare; see original §14 risk).
- **Migrate on startup:** `CREATE TABLE IF NOT EXISTS …` (idempotent).
- **Seed-on-empty:** if `SELECT count(*) = 0`, insert the 6 sample `Document`s from `server/seed.ts`
  (relocated from `src/data/mockDrawings.ts`). The frontend stops carrying any seed/mock data.
- Prepared statements for all queries; `db.transaction(...)` for the seed insert.
- **Validation:** `validate.ts` exposes a zod schema mirroring `Document` (`version: 1`, bounded
  `cols`/`rows`, palette `{ name, rgb: "#rrggbb" }`, `cells` record `"c,r" -> int`). Every `POST`/`PUT`
  body is validated → `400 { error }` on failure. The server is now the trust boundary.

## 7. Frontend migration (sync store → async networked client)

**`src/api/client.ts`** — the only HTTP-aware client module:
- `listDrawings(): Promise<DrawingMeta[]>`, `getDrawing(id): Promise<StoredDrawing | null>` (`null` on 404),
  `createDrawing(doc): Promise<{ id; updatedAt }>`, `saveDrawing(id, doc): Promise<{ updatedAt }>`,
  `deleteDrawing(id): Promise<void>`.
- Injects `Authorization: Bearer <token>` from `localStorage` when present; maps non-2xx to thrown errors;
  a `401` clears the stored token and triggers the auth modal.

**Reactive layer (hand-rolled, replaces `useStore`):**
- `useDrawings()` → `{ data: DrawingMeta[]; status; error; refetch }` (Gallery).
- `useDrawing(id)` → `{ data: StoredDrawing | null; status; error }` (Editor loader + Print).
- Mutation helpers (`create`/`save`/`delete`/duplicate) call `client.ts`, then **invalidate the list** so
  the Gallery refetches — reusing the existing `subscribe` notification idiom, not a new mechanism.

**Per-route changes:**
- **Editor** splits into **loader + view**. The route component `Editor` calls `useDrawing(id)` and renders
  *loading / not-found / error*; once the doc arrives it mounts `<EditorView initialDoc={…} key={id} />`.
  `EditorView` is today's editor body taking `initialDoc` as a prop and seeding `useUndoStack`. `key={id}`
  remounts cleanly on navigation between drawings (fresh undo stack) — removing the `reset()` dance.
  - **Autosave** becomes an async, debounced `PUT` sending the latest doc, ignoring stale in-flight
    responses, driving the `saving` indicator with an added **"save failed — retry"** state (retries
    automatically with a short backoff; the indicator also offers an immediate manual retry). The undo stack
    remains the editor's source of truth, so a failed save never loses work (autosave is already optimistic).
  - The separate `renameDrawing` call **disappears** — renaming edits `doc.title`, which autosave persists.
- **Print** gains a loading state ahead of its existing not-found branch; unchanged once `doc` resolves.
- **Gallery**: `onCreate`/`onImport`/`onCreateFromImage`/duplicate/delete become `async`; the list comes from
  `useDrawings()`. **`GalleryCard`** no longer receives a full `doc` — it takes `{ id, title, updatedAt }`
  and resolves its own thumbnail: check the `gcb:thumb:<id>:<updatedAt>` cache (hit → draw cached PNG, no
  network; miss → `getDrawing(id)`, `renderThumbnail`, cache). The size label comes from the meta's `cols`/`rows`.

**Deletions:** `src/state/store.ts`, `src/data/mockDrawings.ts`, and the `useStore`/`subscribe` exports.
`StoredDrawing` + new `DrawingMeta` move to `shared/types.ts`.

## 8. Auth (`server/auth.ts`)

- Off by default. If `GCB_AUTH_TOKEN` is set, every `/api/*` request must carry
  `Authorization: Bearer <token>`, compared in **constant time** (`crypto.timingSafeEqual`) → `401` on
  mismatch or absence.
- Static/SPA routes are **never** guarded, so the app can always load and present its auth modal.
- Client behavior (original §7): prompt once on first load, store token in `localStorage`, send on every API
  call; a `401` reopens the modal and clears the stored token.

## 9. Error handling

- **Server:** handlers return proper `Response`s; `Bun.serve`'s `error` hook maps unexpected throws to a
  generic `500 { error }` (no stack leak). zod failure → `400`, missing row → `404`, auth → `401`.
- **Client:** `client.ts` throws typed errors; hooks surface `error`; routes render loading/error/not-found;
  autosave shows a retry affordance; `401` routes to the auth modal.

## 10. Testing

- **Server (`bun test`)** against in-memory `bun:sqlite` (`new Database(':memory:')`): list ordering,
  create→get round-trip, `PUT` update + `404`, `DELETE` + `404`, zod `400`, auth `401` when token set, and
  seed-on-empty.
- **Frontend/model (`vitest`)**: existing pure-model suite unchanged; a light `client.ts` test with mocked
  `fetch`.
- Playwright e2e remains deferred (original §11).

## 11. Deployment

1. `bun run build` → `dist/` (Vite).
2. `bun run compile` → cross-compile `dist-server/gcb` for `bun-linux-arm64` (from the Windows dev box).
3. `bun run deploy` → `Bun.$` over the open SSH: `scp` the `gcb` binary + `dist/` to `/opt/gcb/`, copy
   `.env` **only if the Pi has none** (first deploy; never overwrites the install's pinned port/token), then
   `systemctl restart gcb`.

**`gcb.service`** (committed; installed once on the Pi):
- `ExecStart=/opt/gcb/gcb`, `WorkingDirectory=/opt/gcb`, `EnvironmentFile=/opt/gcb/.env`,
  `Restart=on-failure`, `After=network-online.target` + `Wants=network-online.target`, runs as the `pi`
  user. `systemctl enable --now gcb` so it survives reboots.
- SQLite lives at `GCB_DB_PATH`; with `WorkingDirectory=/opt/gcb` the default `./data/gcb.sqlite` resolves
  to `/opt/gcb/data/gcb.sqlite`.

**Update ergonomics:** frontend-only change → resync `dist/` (served live from disk via `Bun.file`, no
recompile, restart optional); server change → recompile + scp binary + restart.

**Backup:** `scp /opt/gcb/data/gcb.sqlite` is a complete, consistent backup (WAL checkpoints on close) —
the entire backup strategy is one file.

## 12. Dev workflow

`bun run dev` (`scripts/dev.ts`) spawns Vite (5173) + `bun --watch server/index.ts` via `Bun.spawn` (no
`concurrently` dep). Vite proxies `/api` → the Bun server on `$GCB_PORT`. Dev DB is a gitignored local file
(`./data/gcb.sqlite`).

## 13. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Bun has **no 32-bit ARM build** | Gate passed: Pi confirmed `aarch64`. Documented as a hard prerequisite for any future host. |
| Cross-compiling arm64 from Windows fails or mismatches glibc | Bun cross-compile is documented/supported; Pi glibc 2.36 ≫ Bun's 2.17 floor. Fallback: `bun build` on the Pi itself (Bun installs via the official script on aarch64). |
| Async hydration complicates the editor | Loader/view split keeps `EditorView` fully synchronous; the parent gates on data presence. |
| Save fails mid-edit | Undo stack is the source of truth; failed `PUT` surfaces a retry, never drops local work. |
| SD-card wear from SQLite | WAL + `synchronous=NORMAL`; writes happen only on manual save (rare). |
| Auth token timing leak | Constant-time comparison (`crypto.timingSafeEqual`). |

## 14. Out of scope (this change)
- Migrating existing `localStorage` drawings (explicit decision: seed-with-samples instead).
- TLS, accounts, real-time collaboration, PWA/offline (unchanged from original §12).
- Embedding `dist/` into the compiled binary (deliberately shipped beside it for independent update cadence).
- Replacing Vite with Bun's bundler on the frontend (out of scope; Bun is server-side only here).
