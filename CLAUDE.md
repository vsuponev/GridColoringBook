# Grid Coloring Book

Self-hosted web app for creating color-by-coordinates puzzle worksheets — a web
rewrite of the `GridColoringPages` Qt 6 desktop app, running on a Raspberry Pi and
reachable from any device on the home LAN. The canonical `.gcp` file format is shared
with the desktop app and round-trips losslessly. It is **full-stack**: a React + Vite
frontend plus a **Bun-native backend** (`server/`, using `Bun.serve` + `bun:sqlite`)
that serves the built app and a REST `/api` storing every drawing in one SQLite file.
The frontend talks to it through a typed HTTP client (`src/api/client.ts`) wrapped by a
reactive store (`src/state/drawingsStore.ts`) — there is no more browser `localStorage`
persistence.

## Source of truth
[`docs/superpowers/specs/2026-05-20-grid-coloring-book-design.md`](docs/superpowers/specs/2026-05-20-grid-coloring-book-design.md)
is the design spec. Before non-trivial changes, check §3 (module responsibilities —
the data + render layer is intentionally framework-agnostic), §6 (tool set + the
canonical 16-color palette and friendly-name table), and §15 (visual & UX direction —
the Montessori workbook aesthetic and the signature two-tone selection ring, which must
stay consistent across active tool, active swatch, canvas hover cell, and the
"Selected" indicator). The spec leads; the KB below describes the code as built.

The **backend** (Bun server, server-side persistence, deployment) is specified in
[`docs/superpowers/specs/2026-06-09-bun-server-backend-design.md`](docs/superpowers/specs/2026-06-09-bun-server-backend-design.md),
which supersedes the original spec's backend rows (§2), architecture (§3), deployment
(§9), and backend-testing (§11) — those described a since-replaced Fastify/Node/Docker plan.

## Build
The toolchain is **Bun** (package manager, runner, test runner for the server, and the
production runtime). Bun installs to `~/.bun/bin`; if a shell can't find `bun`/`bunx`,
prepend it to PATH (see `docs/superpowers/plans/2026-06-09-bun-server/knowledge/run-bun-commands.md`).
```
bun install
bun run setup        # mint .env with a random server port (once per install)
bun run dev          # Vite (5173) + the Bun API server together (scripts/dev.ts)
bun run build        # tsc --noEmit && vite build → dist/
bun run start        # prod: one Bun process serves dist/ + /api on $GCB_PORT
bun run compile      # cross-compile an arm64 single binary → dist-server/gcb
bun run deploy       # build + compile + scp to the Pi + restart the systemd service
bun run test         # vitest run (frontend + pure-model)
bun run test:server  # bun test server/ (server tests — need the Bun runtime for bun:sqlite)
bunx tsc --noEmit                          # type-check the frontend (tsconfig.json)
bunx tsc -p tsconfig.server.json --noEmit  # type-check the server (no-DOM, bun-types)
# NEVER run tsc without --noEmit — see docs/kb/GOTCHAS.md
```
Server tests run under `bun test` (they import `bun:sqlite`); the frontend/model suite
runs under Vitest. The two test runners do not mix. See `README.md` for Raspberry Pi
deployment (single binary + systemd).

## Architecture
Strict layering, foundational modules first. Each directory has an `INDEX.md`.

- `shared/` — canonical `.gcp` `Document` type (+ `DrawingMeta`, `StoredDrawing`), shared by client and server
- `src/model/` — pure data + algorithms over `Document` (no React/DOM)
- `src/render/` — framework-agnostic Canvas2D paint routines
- `server/` — **Bun-native backend**: `Bun.serve` REST `/api` + static `dist/` (SPA fallback), `bun:sqlite` storage, zod validation, optional bearer auth
- `src/api/` — typed async HTTP client over `/api` (the client's only server-aware module)
- `src/state/` — reactive store (`drawingsStore`) over the HTTP client: `useDrawings`/`useDrawing` + mutations + a list-invalidation bus
- `src/hooks/` — React helpers (the undo stack); documented in `src/INDEX.md`
- `src/components/` — React UI primitives (canvas, palette, dialogs)
- `src/routes/` — the Gallery, Editor, and Print route surfaces
- `src/` (`App.tsx`, `main.tsx`) — bootstrap + routing
- `src/styles/` — design tokens + app/print CSS
- `scripts/` — Bun scripts: `setup.ts` (.env), `dev.ts` (dev orchestrator), `deploy.ts` (SSH deploy)

Cross-cutting patterns: see `docs/kb/CROSS_CUTTING.md`.

## Knowledge base
Each module directory listed in the Architecture section contains an `INDEX.md`
describing its purpose, key abstractions, concurrency model, resource lifecycle,
gotchas, and dependencies. Use these to navigate the codebase, understand module
responsibilities, and locate relevant code.

- `docs/kb/CONVENTIONS.md` — development patterns, strict layering, immutability, coding standards.
- `docs/kb/GOTCHAS.md` — cross-cutting traps: the `tsc` no-emit rule, undo/state pitfalls, touch-canvas, image-import calibration.
- `docs/kb/CROSS_CUTTING.md` — patterns spanning modules: the `Document` contract, canvas paint, undo grouping, theming.
- `docs/kb/BUILD.md` — commands, path aliases, dependencies, LAN preview / deployment.
- `docs/kb/TESTING.md` — Vitest setup, running single tests, the property-based model suite.

**When the KB is enough**: architectural questions ("what lives where", module boundaries, dependencies, concurrency model), high-level modification recipes ("which files to touch to add an X"), and pointers into documented comment blocks.

**When to skip the KB and read source directly**: questions needing exact constants (the OkLab matching weights), the precise palette order, line-numbered sequences, or any "what are the exact contents of region R" lookup. The KB summarizes these and loses precision. Treat it as a routing aid that bottoms out in source.

When changing a module's public API or its concurrency/lifecycle model, update its `INDEX.md` in the same commit.
