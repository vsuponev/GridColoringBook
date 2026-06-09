# Task T17: Vite /api proxy

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md, ../knowledge/commit.md

## Dependencies
- Depends on: none (config-only; the Bun server it proxies to is built by T03/T12, but this task does not import any server code)
- Depended on by: T19 (dev orchestration script relies on the `/api` dev proxy being in place)

## Scope
**Files:**
- Modify: `vite.config.ts`

**Test:** none (config-only task; no runtime behavior — verified via `bunx tsc --noEmit`).

**BOUNDARY — you MUST NOT modify any files outside this list.** In particular do NOT touch
`tsconfig.json`, `tsconfig.server.json`, `package.json`, any `server/` file, or any `src/` file.

## Positive Constraints (DO)
- DO keep the existing `react()` plugin, the `resolve.alias` block (`~` → `./src`, `shared` → `./shared`),
  and the `preview` block (with its explanatory comment) exactly as they are.
- DO add a `server.proxy` mapping so that in dev (`vite` on `:5173`) any request to `/api` is forwarded to
  the Bun server. This implements the dev topology in `../shared/architecture.md` ("Vite `:5173` proxies
  `/api` → Bun server `:$GCB_PORT`").
- DO read the Bun server port from `process.env.GCB_PORT`, falling back to the canonical default `47174`
  (the `loadConfig` default port from `../shared/interfaces.md` → `server/config.ts`).
- DO set `changeOrigin: true` on the proxy entry.
- DO keep `server.port: 5173` on the same `server` object as the new `proxy`.

## Negative Constraints (DO NOT)
- DO NOT add a test file for this task — it is config-only with no runtime behavior.
- DO NOT add CORS config, rewrite rules, or a `ws: true` flag — `/api` is plain HTTP JSON.
- DO NOT change the default port (`47174`) or hard-code a different one.
- DO NOT import anything from `server/` into `vite.config.ts` (it must stay buildable without Bun).
- DO NOT touch `package.json` scripts, the aliases, or the `preview` block.
- DO NOT run `tsc` without `--noEmit` (see ../knowledge/typecheck.md — emitting `.js` shadows breaks Vite).
- DO NOT `git add -A` / `git add .`; stage only `vite.config.ts`.

## Implementation Steps

- [ ] **Step 1: Apply the change to `vite.config.ts`.**
  The file currently reads:
  ```typescript
  import { defineConfig } from 'vite';
  import react from '@vitejs/plugin-react';
  import { fileURLToPath } from 'node:url';

  export default defineConfig({
    plugins: [react()],
    resolve: {
      alias: {
        '~': fileURLToPath(new URL('./src', import.meta.url)),
        shared: fileURLToPath(new URL('./shared', import.meta.url)),
      },
    },
    server: { port: 5173 },
    // `npm run preview` serves dist/ on the LAN. `host: true` binds to all
    // interfaces (so phones/tablets can reach it) and prints every IPv4/IPv6
    // address Vite is reachable on. `strictPort` makes the URL stable across
    // sessions — important when another device has bookmarked it.
    preview: { host: true, port: 4173, strictPort: true },
  });
  ```
  Replace the single-line `server: { port: 5173 },` with a `server` block that adds the `/api` proxy.
  Write the full file as follows:
  ```typescript
  import { defineConfig } from 'vite';
  import react from '@vitejs/plugin-react';
  import { fileURLToPath } from 'node:url';

  export default defineConfig({
    plugins: [react()],
    resolve: {
      alias: {
        '~': fileURLToPath(new URL('./src', import.meta.url)),
        shared: fileURLToPath(new URL('./shared', import.meta.url)),
      },
    },
    // In dev the React app runs on :5173 and the Bun API server runs on
    // :$GCB_PORT (default 47174). Proxy `/api` to it so the client can use
    // same-origin relative `/api/...` URLs in both dev and prod (no CORS).
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: `http://localhost:${process.env.GCB_PORT ?? '47174'}`,
          changeOrigin: true,
        },
      },
    },
    // `npm run preview` serves dist/ on the LAN. `host: true` binds to all
    // interfaces (so phones/tablets can reach it) and prints every IPv4/IPv6
    // address Vite is reachable on. `strictPort` makes the URL stable across
    // sessions — important when another device has bookmarked it.
    preview: { host: true, port: 4173, strictPort: true },
  });
  ```

- [ ] **Step 2: Type-check the change.**
  Run the frontend type-check (the command from ../knowledge/typecheck.md):
  ```
  bunx tsc --noEmit
  ```
  Expected: no output, exit code 0. (Vite's `ProxyOptions` type accepts `target: string` and
  `changeOrigin: boolean`; `process.env.GCB_PORT` is typed `string | undefined`, and `?? '47174'`
  narrows it to `string`, so the template literal type-checks cleanly.)

  If you see `error TS2304: Cannot find name 'process'`, that means the `@types/node` typings are not in
  scope for `vite.config.ts`. They are — `node:url` is already imported and used in this same file, which
  proves `@types/node` resolves here — so this error should not occur; do NOT add a workaround. Re-read the
  file and confirm the edit matches Step 1 verbatim.

- [ ] **Step 3: Commit (stage ONLY this task's file).**
  Per ../knowledge/commit.md — explicit path, conventional-commit message, co-author trailer:
  ```
  git add vite.config.ts
  git commit -m "chore(client): proxy dev /api to the Bun server

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```
  Confirm the commit landed on `feat/bun-server` (NOT `master`) and that `git show --stat HEAD` lists
  exactly one file: `vite.config.ts`.

## Acceptance Criteria
- [ ] `vite.config.ts` has `server.proxy['/api']` with `target: \`http://localhost:${process.env.GCB_PORT ?? '47174'}\`` and `changeOrigin: true`.
- [ ] `server.port` remains `5173`; the `resolve.alias` block (`~`, `shared`) and the `preview` block are unchanged.
- [ ] The proxy target falls back to the canonical default port `47174` when `GCB_PORT` is unset (matches `loadConfig` default in ../shared/interfaces.md).
- [ ] No `server/` import was added to `vite.config.ts`; the file still type-checks with the frontend tsconfig.
- [ ] `bunx tsc --noEmit` passes (no output, exit 0).
- [ ] Commit is on `feat/bun-server`, message uses `chore(client):` prefix and the co-author trailer, and stages exactly `vite.config.ts`.
- [ ] No files outside Scope modified.
- [ ] Matches shared/interfaces.md exactly (default port `47174`, the dev `/api → :$GCB_PORT` topology in shared/architecture.md).
