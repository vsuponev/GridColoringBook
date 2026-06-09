# Task T01: Project tooling & Bun adoption

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md, ../knowledge/commit.md
- Spec: ../../../specs/2026-06-09-bun-server-backend-design.md §3 (Tooling shift), §4 (Configuration & environment)

## Dependencies
- Depends on: none (this is the foundational tooling task; it must land first)
- Depended on by: every other task in the plan (they all run under Bun, use `tsconfig.server.json` for server type-checks, and rely on the script names defined here). In particular T02–T12 (server tree), T08/T09 (client tree), T19/T20/T21 (scripts & deploy).

## Scope
**Files:**
- Modify: `package.json`
- Modify: `.gitignore`
- Create: `tsconfig.server.json`
- Create: `.env.example`
- Side-effects of `bun install` (also owned by this task): create `bun.lock`, delete `package-lock.json`.

**BOUNDARY — you MUST NOT modify any files outside this list.** Do NOT touch `tsconfig.json`, any file under `src/`, `shared/`, `server/`, or `scripts/`, the in-flight `INDEX.md` / `CLAUDE.md` / `docs/kb/` changes, or anything else. This task only sets up tooling.

## Step 0 — Prerequisite (manual, one-time, on the dev box)
Bun must be installed on the Windows dev box before any script in this plan runs. Install it once via PowerShell:

```
powershell -c "irm bun.sh/install.ps1 | iex"
```

Then confirm it is on `PATH` (expect a version line, e.g. `1.x.y`):

```
bun --version
```

If `bun --version` fails, stop — nothing downstream in this plan will run.

## Positive Constraints (DO)
- DO adopt `bun` as the repo package manager + script runner. Run `bun install` so it migrates `package-lock.json` → text `bun.lock`, then delete `package-lock.json`.
- DO add `zod` to `dependencies` and `bun-types` to `devDependencies`.
- DO set the `package.json` `scripts` block EXACTLY as specified in the implementation steps (including the removed `preview` script — it is replaced by `start`).
- DO create `tsconfig.server.json` with a no-DOM lib, `bun-types`, and an `include` covering `server`, `scripts`, and `shared`. `src/model` is intentionally NOT in `include` — `src/model/imageImport.ts` is DOM-dependent; the server reaches `~/model/document` via tsc import-following instead (the `~/*` path keeps it resolvable, and tsc type-checks only the DOM-free files it actually imports, never `imageImport.ts`).
- DO add `data/` and `dist-server/` to `.gitignore` (`.env` is already ignored — see Negative Constraints).
- DO keep committing `bun.lock` (it is the lockfile; it is NOT gitignored).
- DO document all four env vars in `.env.example`.

## Negative Constraints (DO NOT)
- DO NOT modify `tsconfig.json` — the existing frontend config keeps owning `src/`. The server config is a SEPARATE file.
- DO NOT add a `~/*` path alias to `tsconfig.server.json` — server code uses RELATIVE imports; only the `shared/*` and (for the model reuse) `~/*` paths are needed for type resolution of the `src/model/document` import + shared imports. Per the frozen guidance the server tsconfig DOES define `~/*` and `shared/*` paths so `server/seed.ts`'s `~/model/document` import resolves; server source files themselves still use relative imports.
- DO NOT add a duplicate `.env` line to `.gitignore` — line 28 already contains `.env`. Only add `data/` and `dist-server/`.
- DO NOT install `dotenv`, `concurrently`, `better-sqlite3`, or any HTTP framework — they are explicitly out of scope (Bun provides env loading, process spawning, SQLite, and HTTP natively).
- DO NOT commit `package-lock.json` (you are deleting it) and DO NOT use `git add -A` / `git add .` — there is unrelated in-flight work in the tree.
- DO NOT keep the `preview` script — it is removed in favor of `start`.

## Implementation Steps

This task has NO runtime behavior to test (it is config + tooling only). Per the plan format, the test cycle is replaced by `tsc --noEmit` verification under both tsconfigs.

- [ ] **Step 1: Rewrite `package.json` (deps + scripts).** Replace the file's contents EXACTLY with the following. This adds `zod` to `dependencies`, `bun-types` to `devDependencies`, and sets the full `scripts` block (note: `preview` is removed; `start`, `compile`, `setup`, `deploy`, `test:server` are added; `dev`/`build`/`test`/`test:watch` updated to the frozen values).

```json
{
  "name": "grid-coloring-book",
  "private": true,
  "version": "0.1.0",
  "license": "Unlicense",
  "type": "module",
  "scripts": {
    "dev": "bun scripts/dev.ts",
    "build": "tsc --noEmit && vite build",
    "start": "bun server/index.ts",
    "compile": "bun build server/index.ts --compile --target=bun-linux-arm64 --outfile dist-server/gcb",
    "setup": "bun scripts/setup.ts",
    "deploy": "bun scripts/deploy.ts",
    "test": "vitest run",
    "test:server": "bun test server",
    "test:watch": "vitest"
  },
  "dependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "react-router-dom": "^7.1.1",
    "zod": "^4.0.0"
  },
  "devDependencies": {
    "@types/node": "^25.9.1",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^4.3.4",
    "bun-types": "^1.3.0",
    "typescript": "^5.7.2",
    "vite": "^6.0.5",
    "vitest": "^2.1.9"
  }
}
```

  > Version note: `zod ^4.0.0` (zod v4 is the current major as of 2026-06 — T04's schema uses the v4 two-arg `z.record(keyType, valueType)` form) and `bun-types ^1.3.0` (tracks the Bun 1.3.x line). If `bun install` (Step 4) resolves newer compatible minors/patches, accept whatever `bun.lock` pins — do NOT hand-edit the lockfile.

- [ ] **Step 2: Create `tsconfig.server.json`.** Write this file EXACTLY. It uses ESNext target/module/resolution, an ESNext-only lib (NO DOM), `bun-types`, strict + noEmit, and includes `server`, `scripts`, and `shared`. The `~/*` and `shared/*` paths let `server/seed.ts`'s `~/model/document` import and shared imports resolve. NOTE: `src/model` is intentionally NOT in `include` — `src/model/imageImport.ts` is DOM-dependent (`ImageData`/`HTMLImageElement`/`document`); the server reaches `~/model/document` via tsc import-following instead, so tsc type-checks only the DOM-free files actually imported, never `imageImport.ts`.

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ESNext"],
    "types": ["bun-types"],
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "verbatimModuleSyntax": true,
    "baseUrl": ".",
    "paths": {
      "~/*": ["src/*"],
      "shared/*": ["shared/*"]
    }
  },
  "include": ["server", "scripts", "shared"]
}
```

- [ ] **Step 3: Update `.gitignore`.** Append the two new ignore entries. `.env` is already ignored (existing line 28 `.env`), so do NOT re-add it. Add only `data/` (the runtime SQLite directory) and `dist-server/` (the compiled binary output). Use this exact Edit: locate the existing `# Build output` block and add the new lines right after `dist/` / `build/`.

  Find:
```
# Build output
dist/
build/
```
  Replace with:
```
# Build output
dist/
build/
dist-server/

# Runtime data (SQLite db + WAL)
data/
```

- [ ] **Step 4: Create `.env.example`.** Write this file EXACTLY — it documents all four env vars (`GCB_PORT`, `GCB_DB_PATH`, `GCB_STATIC_DIR`, `GCB_AUTH_TOKEN`) with comments, matching the spec §4 defaults. It is a template; the real `.env` is gitignored and generated by `bun run setup`.

```dotenv
# Grid Coloring Book — server environment.
# Copy to `.env` (gitignored) or run `bun run setup` to generate one with a random port.
# Bun auto-loads `.env` then `.env.local`; do NOT use dotenv.

# TCP port the server binds on 0.0.0.0.
# Default 47174 (dev fallback). `bun run setup` mints a random high port (49152-65535) for installs.
GCB_PORT=47174

# Path to the SQLite database file. The directory is created on first run.
# Default: ./data/gcb.sqlite  (use ":memory:" only in tests).
GCB_DB_PATH=./data/gcb.sqlite

# Directory of the built frontend that the server serves (with SPA fallback).
# Default: ./dist  (produced by `bun run build`).
GCB_STATIC_DIR=./dist

# Optional shared bearer token. When set, every /api/* request must send
# `Authorization: Bearer <token>` (constant-time compared). Leave unset/blank to disable auth.
# GCB_AUTH_TOKEN=
```

- [ ] **Step 5: Run `bun install` and delete the npm lockfile.** Install dependencies under Bun; it migrates `package-lock.json` → text `bun.lock`. Then remove the npm lockfile so the repo has a single source of truth.

```
bun install
```
  Expected: Bun resolves and installs deps (including `zod` and `bun-types`), prints an install summary, and writes `bun.lock`. Then delete the npm lockfile:

```
del package-lock.json
```
  (POSIX/Bash equivalent: `rm package-lock.json`.) Verify only `bun.lock` remains:

```
bun pm ls
```
  Expected: a dependency tree including `zod` and `bun-types`; `package-lock.json` is gone, `bun.lock` exists.

- [ ] **Step 6: Verify the frontend type-check still passes.** The existing `tsconfig.json` is unchanged, so this must remain green.

```
bunx tsc --noEmit
```
  Expected: no output, exit 0.

- [ ] **Step 7: Verify the server type-check passes.** Only `shared/` resolves under the new config so far (no `server/` or `scripts/` source exists yet), so this checks that the config itself is valid and the included shared files type-check under the no-DOM lib + `bun-types`.

```
bunx tsc -p tsconfig.server.json --noEmit
```
  Expected: no output, exit 0.

  > `src/model/*` is NOT uniformly DOM-agnostic — `src/model/imageImport.ts` uses `ImageData`/`HTMLImageElement`/`document`. That is why `src/model` is excluded from `include`; the server only ever needs `src/model/document.ts`, which tsc type-checks transitively via `server/seed.ts`'s `~/model/document` import (import-following type-checks imported files even when not in `include`). If this step errors with DOM types, do NOT add `DOM` to `lib` — confirm `include` is `["server","scripts","shared"]` and that no server file imports a DOM-dependent model module.

- [ ] **Step 8: Commit ONLY this task's files.** Stage by explicit path (the four edited/created tracked files plus the new `bun.lock`, and stage the `package-lock.json` deletion). Never `git add -A`.

```
git add package.json tsconfig.server.json .env.example .gitignore bun.lock package-lock.json
git commit -m "chore: adopt Bun tooling and add server tsconfig

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```
  - `git add package-lock.json` after deletion stages its removal (git records the delete).
  - Confirm the working tree has no unrelated staged files:
```
git status --short
```
  Expected: the commit includes exactly `package.json`, `tsconfig.server.json`, `.env.example`, `.gitignore`, `bun.lock` (added/modified) and `package-lock.json` (deleted) — nothing else.

## Acceptance Criteria
- [ ] `package.json` `scripts` block matches the frozen values EXACTLY: `dev`=`bun scripts/dev.ts`, `build`=`tsc --noEmit && vite build`, `start`=`bun server/index.ts`, `compile`=`bun build server/index.ts --compile --target=bun-linux-arm64 --outfile dist-server/gcb`, `setup`=`bun scripts/setup.ts`, `deploy`=`bun scripts/deploy.ts`, `test`=`vitest run`, `test:server`=`bun test server`, `test:watch`=`vitest`. No `preview` script remains.
- [ ] `zod` is in `dependencies`; `bun-types` is in `devDependencies`.
- [ ] `tsconfig.server.json` exists with `target`/`module`/`moduleResolution` = `ESNext`/`ESNext`/`bundler`, `lib` = `["ESNext"]` (NO DOM), `types` = `["bun-types"]`, `strict`/`noEmit`/`skipLibCheck`/`esModuleInterop`/`resolveJsonModule`/`verbatimModuleSyntax` set, `baseUrl` = `"."`, `paths` = `{ "~/*": ["src/*"], "shared/*": ["shared/*"] }`, and `include` = `["server","scripts","shared"]` (NOT `src/model` — `src/model/imageImport.ts` is DOM-dependent; the server reaches `~/model/document` via tsc import-following instead).
- [ ] `tsconfig.json` is UNCHANGED (not in the diff).
- [ ] `.gitignore` ignores `data/` and `dist-server/`; `.env` remains ignored (no duplicate `.env` line added).
- [ ] `.env.example` documents `GCB_PORT`, `GCB_DB_PATH`, `GCB_STATIC_DIR`, `GCB_AUTH_TOKEN` with comments and the spec §4 defaults.
- [ ] `bun install` succeeded; `bun.lock` exists and is committed; `package-lock.json` is deleted and its deletion is committed.
- [ ] `bunx tsc --noEmit` passes (exit 0, no output).
- [ ] `bunx tsc -p tsconfig.server.json --noEmit` passes (exit 0, no output).
- [ ] The commit stages ONLY this task's files (no files outside Scope modified); `git add -A`/`git add .` was NOT used; the commit is on `feat/bun-server`, not `master`; the co-author trailer is present.
- [ ] Matches shared/interfaces.md exactly (this task defines no cross-task code signatures; the constraint is satisfied by introducing none).
