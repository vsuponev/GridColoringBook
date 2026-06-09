# Bun Server & Server-Side Persistence — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (parallel, same session) or
> superpowers:executing-plans (sequential, separate session) to implement this plan. Steps use checkbox
> (`- [ ]`) syntax for tracking.

**Goal:** Add a Bun-native server that serves the built app and persists all drawings in SQLite, and rewire
the React frontend from its `localStorage` store to that server's REST API.

**Architecture:** One Bun process serves `/api/*` (CRUD over `bun:sqlite`, each drawing one row of canonical
`.gcp` JSON) and the static `dist/` (SPA fallback). The client's synchronous in-memory store is replaced by a
typed async `client.ts` + a hand-rolled reactive `drawingsStore.ts`. Strict layering: types → config/validate/
seed → db → routes → composition root; client → store → routes/components. Server is built bottom-up in
parallel with introducing the new client layer; `store.ts` is deleted only after all consumers migrate.

**Tech Stack:** Bun (runtime, `Bun.serve`, `bun:sqlite`, `bun test`, `bun build --compile`), TypeScript, zod,
React 19 + Vite (frontend, unchanged), Vitest (frontend tests), systemd (deploy on a Raspberry Pi 4 / aarch64).

**Design doc:** [`../../specs/2026-06-09-bun-server-backend-design.md`](../../specs/2026-06-09-bun-server-backend-design.md)

**Planned by:** claude-opus-4-8

---

## Dependency Graph

| Task | Depends On | Files Created/Modified |
|------|-----------|------------------------|
| T01 | — | `package.json`, `tsconfig.server.json` (new), `.gitignore`, `.env.example` (new) |
| T02 | — | `shared/types.ts` |
| T03 | T01 | `server/config.ts`, `server/config.test.ts` |
| T04 | T01, T02 | `server/validate.ts`, `server/validate.test.ts` |
| T05 | T02 | `server/seed.ts`, `server/seed.test.ts` |
| T06 | T02, T05 | `server/db.ts`, `server/db.test.ts` |
| T07 | T03 | `server/auth.ts`, `server/auth.test.ts` |
| T08 | T02 | `src/api/client.ts`, `src/api/client.test.ts` |
| T09 | T08 | `src/state/drawingsStore.ts`, `src/state/drawingsStore.test.ts` |
| T10 | T03 | `server/static.ts`, `server/static.test.ts` |
| T11 | T04, T06 | `server/routes/drawings.ts`, `server/routes/drawings.test.ts` |
| T12 | T03, T07, T10, T11 | `server/index.ts`, `server/index.test.ts` |
| T13 | T09 | `src/routes/Gallery.tsx`, `src/components/GalleryCard.tsx` |
| T14 | T09 | `src/routes/Editor.tsx` |
| T15 | T09 | `src/routes/Print.tsx` |
| T16 | T13, T14, T15 | delete `src/state/store.ts`, delete `src/data/mockDrawings.ts`, `src/state/INDEX.md` |
| T17 | T01 | `vite.config.ts` |
| T18 | T01 | `scripts/setup.ts` |
| T19 | T12, T17 | `scripts/dev.ts` |
| T20 | T12 | `scripts/deploy.ts`, `gcb.service` (new), `docs/kb/BUILD.md` |
| T21 | T09, T12 | `server/INDEX.md` (new), `src/api/INDEX.md` (new) |

```dot
digraph deps {
    rankdir=LR;
    T01; T02;
    T01 -> T03; T01 -> T04; T01 -> T17; T01 -> T18;
    T02 -> T04; T02 -> T05; T02 -> T06; T02 -> T08;
    T05 -> T06;
    T03 -> T07; T03 -> T10; T03 -> T12;
    T04 -> T11; T06 -> T11;
    T07 -> T12; T10 -> T12; T11 -> T12;
    T08 -> T09;
    T09 -> T13; T09 -> T14; T09 -> T15; T09 -> T21;
    T13 -> T16; T14 -> T16; T15 -> T16;
    T12 -> T19; T17 -> T19; T12 -> T20; T12 -> T21;
}
```

**Wave Schedule:**
- **Wave 1:** T01, T02 (no dependencies)
- **Wave 2:** T03, T04, T05, T08, T17, T18
- **Wave 3:** T06, T07, T09, T10
- **Wave 4:** T11, T13, T14, T15
- **Wave 5:** T12, T16
- **Wave 6:** T19, T20, T21

> **File-conflict check:** no two tasks without a dependency edge modify the same file. The frontend route
> migrations (T13/T14/T15) each own distinct files; the cleanup (T16) is the sole deleter of `store.ts` /
> `mockDrawings.ts` and runs only after all three migrations.

## Task Index

| ID  | Name | File | Description |
|-----|------|------|-------------|
| T01 | Project tooling & Bun adoption | `tasks/T01-tooling.md` | `bun install`, scripts, `tsconfig.server.json`, deps (zod, bun-types), `.env` hygiene |
| T02 | Shared `StoredDrawing` type | `tasks/T02-shared-types.md` | Add `StoredDrawing` to `shared/types.ts` |
| T03 | Server config | `tasks/T03-config.md` | `loadConfig(env)` → validated `AppConfig` from `Bun.env` |
| T04 | Document validation | `tasks/T04-validate.md` | zod `validateDocument` + `ValidationError` |
| T05 | Seed data | `tasks/T05-seed.md` | `SEED_DOCUMENTS` (6 samples relocated from mockDrawings) |
| T06 | SQLite data layer | `tasks/T06-db.md` | `bun:sqlite` open/migrate/seed + CRUD functions |
| T07 | Auth guard | `tasks/T07-auth.md` | Optional constant-time bearer `checkAuth` |
| T08 | HTTP client | `tasks/T08-client.md` | Async `client.ts` over `/api` + auth token helpers |
| T09 | Reactive store | `tasks/T09-store.md` | `useDrawings`/`useDrawing` + mutations (replaces `store.ts`) |
| T10 | Static file serving | `tasks/T10-static.md` | `serveStatic` via `Bun.file` + SPA fallback |
| T11 | Drawings API router | `tasks/T11-routes.md` | `handleApi(db, req)` CRUD endpoints |
| T12 | Server composition root | `tasks/T12-index.md` | `createFetchHandler` + `Bun.serve` main |
| T13 | Migrate Gallery + GalleryCard | `tasks/T13-gallery.md` | Async list + self-resolving thumbnails |
| T14 | Migrate Editor | `tasks/T14-editor.md` | Loader/view split + async autosave |
| T15 | Migrate Print | `tasks/T15-print.md` | Async load + loading state |
| T16 | Remove old store | `tasks/T16-cleanup.md` | Delete `store.ts` + `mockDrawings.ts`; update INDEX |
| T17 | Vite `/api` proxy | `tasks/T17-vite-proxy.md` | Dev proxy `/api` → Bun server |
| T18 | `.env` setup script | `tasks/T18-setup-script.md` | Random-once port + optional token generator |
| T19 | Dev runner script | `tasks/T19-dev-script.md` | Spawn Vite + `bun --watch server` together |
| T20 | Deploy script + systemd | `tasks/T20-deploy.md` | `Bun.$` SSH deploy, `gcb.service`, BUILD.md |
| T21 | KB docs | `tasks/T21-kb-docs.md` | `server/INDEX.md`, `src/api/INDEX.md` |

## Execution Handoff

**Plan complete and saved to `docs/superpowers/plans/2026-06-09-bun-server/plan.md`.**

1. **Subagent-Driven (this session)** — dispatch fresh subagent per task, review between tasks.
2. **Parallel Session (separate)** — open new session with executing-plans, batch execution.
