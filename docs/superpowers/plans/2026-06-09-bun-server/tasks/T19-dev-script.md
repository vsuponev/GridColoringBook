# Task T19: Dev runner script

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md, ../knowledge/commit.md

## Dependencies
- Depends on:
  - T01 (project tooling — `package.json` `dev` script is `bun scripts/dev.ts`; `tsconfig.server.json`
    includes `scripts` and provides `bun-types`, so `Bun.spawn` / `Bun.env` type-check)
  - T12 (`server/index.ts` exists — this script launches it under `bun --watch`)
  - T17 (Vite `/api` proxy — the spawned Vite dev server forwards `/api` to the Bun server)
- Depended on by: none (leaf orchestration script)

## Scope
**Files:**
- Create: `scripts/dev.ts`

**Test:** none. This is an orchestration script whose only effect is launching two long-lived child
processes; the plan explicitly forbids actually launching servers here. There is no pure unit of behavior to
assert, so per the plan format the test cycle is replaced by a `tsc --noEmit` verification step (Step 2).

**BOUNDARY — you MUST NOT modify any files outside this list.** In particular do NOT touch `package.json`
(the `dev` → `bun scripts/dev.ts` wiring is owned by T01), `vite.config.ts` (the proxy is owned by T17),
`tsconfig.server.json`, any `server/` file, or any `src/` file. Do NOT create a `scripts/dev.test.ts`.

## Positive Constraints (DO)
- DO write `scripts/dev.ts` as a Bun script (runs under Bun only; uses `Bun.spawn` and `Bun.env`).
- DO spawn exactly two child processes with `Bun.spawn`:
  - Frontend: `["bunx", "vite"]` (Vite dev server on `:5173`).
  - API: `["bun", "--watch", "server/index.ts"]` (Bun API server on `$GCB_PORT`).
- DO inherit stdio for both children so their HMR / request logs stream straight to this terminal
  (`stdio: ['inherit', 'inherit', 'inherit']`).
- DO resolve the API port for the printed URL from `Bun.env.GCB_PORT`, falling back to the canonical default
  `'47174'` (the `loadConfig` default from `../shared/interfaces.md` → `server/config.ts`, and the same
  fallback T17's Vite proxy uses) — so the two stay in lockstep.
- DO print both URLs after spawning: the frontend dev URL `http://localhost:5173` and the API URL
  `http://localhost:<port>`.
- DO install a `SIGINT` handler (via `process.on('SIGINT', …)`) that kills BOTH children (`proc.kill()`),
  so Ctrl-C tears the whole dev environment down cleanly.
- DO ALSO kill the surviving child when either child exits on its own (wire each `Bun.spawn` with an
  `onExit` that kills the other and exits the parent), so a crashed Vite or server does not leave an orphan.
- DO keep the script tiny and dependency-free — `Bun.spawn` replaces any need for `concurrently`.

## Negative Constraints (DO NOT)
- DO NOT actually run / launch the servers as part of executing this plan task (no `bun run dev`, no
  `bun scripts/dev.ts`). Verification is type-check only.
- DO NOT add a test file (`scripts/dev.test.ts`) — there is no isolatable behavior and spawning real servers
  in a test is out of scope.
- DO NOT add any dependency (`concurrently`, `npm-run-all`, `dotenv`, etc.) — Bun provides spawning and env
  loading natively.
- DO NOT import anything from `server/` or `src/` into this script — it orchestrates processes, it does not
  link the server code.
- DO NOT use `process.env`; read env via `Bun.env` per `../shared/conventions.md` (Bun specifics).
- DO NOT change the frontend port (`5173`) or the default API port (`47174`); do NOT hard-code a non-default
  port.
- DO NOT `git add -A` / `git add .`; stage only `scripts/dev.ts`.

## Implementation Steps

- [ ] **Step 1: Create `scripts/dev.ts`.**
  Write this file EXACTLY:

  ```typescript
  /**
   * Dev orchestrator: runs the Vite frontend (:5173) and the Bun API server
   * (`bun --watch server/index.ts`, on $GCB_PORT) side by side, with shared
   * stdio. Ctrl-C (SIGINT) tears both down; if either child exits on its own,
   * the other is killed so no orphan process is left behind.
   *
   * Bun-only script (uses Bun.spawn / Bun.env). Launched by `bun run dev`.
   */

  // The Bun API server's port — matches server/config.ts's loadConfig default
  // and the Vite proxy fallback in vite.config.ts, so dev stays in lockstep.
  const apiPort = Bun.env.GCB_PORT ?? '47174';

  /** Kill a child process if it is still running. */
  function stop(child: { kill: () => void }): void {
    child.kill();
  }

  const frontend = Bun.spawn(['bunx', 'vite'], {
    stdio: ['inherit', 'inherit', 'inherit'],
    onExit() {
      stop(api);
      process.exit(0);
    },
  });

  const api = Bun.spawn(['bun', '--watch', 'server/index.ts'], {
    stdio: ['inherit', 'inherit', 'inherit'],
    onExit() {
      stop(frontend);
      process.exit(0);
    },
  });

  process.on('SIGINT', () => {
    stop(frontend);
    stop(api);
    process.exit(0);
  });

  console.log(`Frontend (Vite):  http://localhost:5173`);
  console.log(`API (Bun server): http://localhost:${apiPort}`);
  ```

  Notes on the shape (do not deviate):
  - `frontend` is referenced inside `api`'s `onExit`. Because `onExit` only fires asynchronously (after this
    module has finished evaluating and both `const` bindings exist), the forward reference to `frontend`
    from the `api` spawn — and to `api` from the `frontend` spawn — is safe at runtime. Keep the two
    `Bun.spawn` calls in this order (`frontend` first, then `api`).
  - `Bun.env.GCB_PORT` is typed `string | undefined`; `?? '47174'` narrows it to `string` for the template
    literal, so it type-checks cleanly under `tsconfig.server.json`.
  - `stdio: ['inherit', 'inherit', 'inherit']` makes both children share this terminal's stdin/stdout/stderr.

- [ ] **Step 2: Type-check the script (verification — do NOT launch the servers).**
  `scripts/` is in `tsconfig.server.json`'s `include` (set by T01), and `bun-types` provides the `Bun.spawn`
  / `Bun.env` / `process` types. Run the server type-check (command from `../knowledge/typecheck.md`):
  ```
  bunx tsc -p tsconfig.server.json --noEmit
  ```
  Expected: no output, exit code 0.

  If you see `error TS2304: Cannot find name 'Bun'` or `Cannot find name 'process'`, the `bun-types` types
  are not in scope — that means T01 has not landed (its `tsconfig.server.json` `types: ["bun-types"]` is the
  prerequisite). STOP and report it as a dependency inconsistency; do NOT add a `/// <reference>` or weaken
  the config to work around it.

  > Reminder (`../knowledge/typecheck.md`): NEVER run `tsc` without `--noEmit` — emitting `.js` shadows
  > breaks Vite. This task runs only the `-p tsconfig.server.json --noEmit` form above.

- [ ] **Step 3: Commit ONLY this task's file.**
  Per `../knowledge/commit.md` — explicit path, conventional-commit message, co-author trailer:
  ```
  git add scripts/dev.ts
  git commit -m "chore(dev): bun dev orchestrator spawning vite + watched api server

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```
  Confirm the commit landed on `feat/bun-server` (NOT `master`) and that `git show --stat HEAD` lists exactly
  one file: `scripts/dev.ts`. Do NOT `git add -A` — there is unrelated in-flight work in the tree.

## Acceptance Criteria
- [ ] `scripts/dev.ts` exists and spawns exactly two children via `Bun.spawn`: `['bunx', 'vite']` and
  `['bun', '--watch', 'server/index.ts']`.
- [ ] Both children use `stdio: ['inherit', 'inherit', 'inherit']`.
- [ ] A `process.on('SIGINT', …)` handler kills BOTH children (`.kill()`) and exits.
- [ ] Each child's `onExit` kills the other child and exits the parent (no orphan on a one-sided crash).
- [ ] The API URL is printed using a port read from `Bun.env.GCB_PORT` with a `'47174'` fallback (matches the
  `loadConfig` default in `../shared/interfaces.md` and the T17 Vite-proxy fallback); the frontend URL is
  `http://localhost:5173`.
- [ ] Env is read via `Bun.env` (not `process.env`); no dependency is added; nothing is imported from
  `server/` or `src/`.
- [ ] `bunx tsc -p tsconfig.server.json --noEmit` passes (no output, exit 0).
- [ ] The servers were NOT launched as part of this task (verification is type-check only).
- [ ] No test file was created.
- [ ] Commit is on `feat/bun-server`, uses the `chore(dev):` prefix and the co-author trailer, and stages
  exactly `scripts/dev.ts`.
- [ ] No files outside Scope (`scripts/dev.ts`) are modified.
- [ ] Matches `../shared/interfaces.md` exactly (default API port `47174`; the dev topology — Vite `:5173`
  + `bun --watch server/index.ts` — in `../shared/architecture.md`).
