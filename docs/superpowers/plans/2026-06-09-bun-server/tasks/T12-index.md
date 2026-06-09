# Task T12: Server composition root

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md, ../knowledge/run-server-tests.md, ../knowledge/commit.md

## Dependencies
- Depends on:
  - T02 (`shared/types.ts` adds `StoredDrawing`)
  - T03 (`server/config.ts` — `loadConfig`, `AppConfig`)
  - T04 (`server/validate.ts` — `ValidationError`)
  - T06 (`server/db.ts` — `openDb`, `Database`)
  - T07 (`server/auth.ts` — `checkAuth`)
  - T10 (`server/static.ts` — `serveStatic`)
  - T11 (`server/routes/drawings.ts` — `handleApi`)
- Depended on by:
  - T19 (dev orchestration script — runs `server/index.ts` under `bun --watch`)
  - T20 (deploy / `bun build --compile` of `server/index.ts`)
  - T21 (docs / README)

## Scope
**Files:**
- Create: `server/index.ts`
- Test: `server/index.test.ts`

**BOUNDARY — you MUST NOT modify any files outside this list.** In particular do NOT touch
`server/config.ts`, `server/db.ts`, `server/auth.ts`, `server/static.ts`, `server/routes/drawings.ts`,
`server/validate.ts`, `shared/types.ts`, `package.json`, or `tsconfig.server.json` — they are owned by other
tasks and are already in place when this task runs.

## Positive Constraints (DO)
- Export `createFetchHandler(db: Database, config: AppConfig): (req: Request) => Promise<Response>` with the
  EXACT signature from `shared/interfaces.md` (§ Composition root).
- Use RELATIVE imports within `server/` (`./config`, `./db`, `./auth`, `./static`, `./routes/drawings`,
  `./validate`). Import `Database` from `bun:sqlite`; import the shared `Document`/`AppConfig` types via the
  relative module paths shown below.
- Inside the returned handler: wrap everything in a single top-level `try/catch`. Apply `checkAuth` ONLY to
  `/api/*` requests. Then call `handleApi(db, req)`; if it returns a `Response`, return it; if it returns
  `null`, fall through to `await serveStatic(req, config)`.
- In `catch`: map `ValidationError` to `400` and everything else to `500`, both with a JSON body
  `{ error: string }` and `Content-Type: application/json`. Never leak a stack trace.
- Gate the listening entrypoint behind `if (import.meta.main)`: `loadConfig()` → `openDb(config.dbPath)` →
  `Bun.serve({ port, hostname: '0.0.0.0', fetch, error })`, then `console.log` the bound URL.
- Detect an `/api` request by checking the request URL pathname (parse with `new URL(req.url)` and test
  `pathname.startsWith('/api/')` or `pathname === '/api'`), NOT by a naive substring of the full URL (a query
  string or static path could contain the literal text).
- Read env only inside `loadConfig` (T03); this file passes no `env` arg so `loadConfig()` defaults to
  `Bun.env`.

## Negative Constraints (DO NOT)
- DO NOT call `checkAuth` for non-`/api` (static/SPA) routes — the app must always be able to load and show
  its auth modal (design §8).
- DO NOT add SQL, zod, or `Bun.file` calls here — this is the wiring layer only; the only collaborators are
  the imported functions.
- DO NOT bind a port inside `createFetchHandler` or at module top level — `Bun.serve` runs only under
  `import.meta.main`, so importing this module in a test does not start a server.
- DO NOT re-export or redefine `AppConfig`, `ValidationError`, `Document`, or any collaborator — import them.
- DO NOT use `git add -A` / `git add .` — stage only this task's two files by explicit path.

## Implementation Steps

- [ ] **Step 1: Write the failing test (`server/index.test.ts`).**
  Full file:

  ```typescript
  import { describe, it, expect } from 'bun:test';
  import { mkdtempSync, writeFileSync } from 'node:fs';
  import { tmpdir } from 'node:os';
  import { join } from 'node:path';
  import { openDb } from './db';
  import type { AppConfig } from './config';
  import type { Document } from '../shared/types';
  import { createFetchHandler } from './index';

  // A real-shaped Document (matches shared/types.ts) for the invalid-vs-valid POST checks.
  const validDoc: Document = {
    version: 1,
    title: 'Test',
    cols: 2,
    rows: 2,
    palette: [{ name: 'Black', rgb: '#000000' }],
    cells: { '0,0': 0 },
  };

  // Build a config pointing at an in-memory DB and a temp static dir holding an index.html.
  function makeConfig(authToken: string | null): AppConfig {
    const dir = mkdtempSync(join(tmpdir(), 'gcb-static-'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>GCB</title>');
    return {
      port: 47174,
      dbPath: ':memory:',
      staticDir: dir,
      authToken,
    };
  }

  function makeHandler(authToken: string | null) {
    const config = makeConfig(authToken);
    const db = openDb(':memory:');
    return createFetchHandler(db, config);
  }

  describe('createFetchHandler', () => {
    it('should return 200 for GET /api/drawings when auth is disabled', async () => {
      const handler = makeHandler(null);
      const res = await handler(new Request('http://localhost/api/drawings'));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(Array.isArray(body)).toBe(true);
    });

    it('should return 401 for an /api request without the bearer token when auth is enabled', async () => {
      const handler = makeHandler('secret-token');
      const res = await handler(new Request('http://localhost/api/drawings'));
      expect(res.status).toBe(401);
    });

    it('should return 200 for an /api request with the correct bearer token when auth is enabled', async () => {
      const handler = makeHandler('secret-token');
      const res = await handler(
        new Request('http://localhost/api/drawings', {
          headers: { Authorization: 'Bearer secret-token' },
        }),
      );
      expect(res.status).toBe(200);
    });

    it('should NOT guard static routes when auth is enabled (SPA fallback stays open)', async () => {
      const handler = makeHandler('secret-token');
      const res = await handler(new Request('http://localhost/gallery'));
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text).toContain('<!doctype html>');
    });

    it('should serve index.html for an unknown non-api path (SPA fallback)', async () => {
      const handler = makeHandler(null);
      const res = await handler(new Request('http://localhost/editor/abc'));
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text).toContain('<!doctype html>');
    });

    it('should return 400 for a POST /api/drawings with an invalid body', async () => {
      const handler = makeHandler(null);
      const res = await handler(
        new Request('http://localhost/api/drawings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{ not valid json',
        }),
      );
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(typeof body.error).toBe('string');
    });

    it('should round-trip create then read a valid drawing through the handler', async () => {
      const handler = makeHandler(null);
      const created = await handler(
        new Request('http://localhost/api/drawings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(validDoc),
        }),
      );
      expect(created.status).toBe(201);
      const { id } = (await created.json()) as { id: string };
      const read = await handler(new Request(`http://localhost/api/drawings/${id}`));
      expect(read.status).toBe(200);
      const stored = (await read.json()) as { id: string; doc: Document };
      expect(stored.id).toBe(id);
      expect(stored.doc.title).toBe('Test');
    });
  });
  ```

- [ ] **Step 2: Run the test and watch it FAIL.**
  Command (from `../knowledge/run-server-tests.md`):
  ```
  bun test server/index.test.ts
  ```
  Expected: failure because `server/index.ts` does not exist yet — bun reports a module-resolution error
  (`Cannot find module './index'`) / the suite cannot import `createFetchHandler`, so 0 tests pass.

- [ ] **Step 3: Implement `server/index.ts` (minimal).**
  Full file:

  ```typescript
  import { Database } from 'bun:sqlite';
  import { loadConfig } from './config';
  import type { AppConfig } from './config';
  import { openDb } from './db';
  import { checkAuth } from './auth';
  import { serveStatic } from './static';
  import { handleApi } from './routes/drawings';
  import { ValidationError } from './validate';

  /** JSON error response with the canonical `{ error }` body. */
  function errorResponse(message: string, status: number): Response {
    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  function isApiRequest(req: Request): boolean {
    const { pathname } = new URL(req.url);
    return pathname === '/api' || pathname.startsWith('/api/');
  }

  /**
   * Pure, testable request handler. Order: auth guard (api routes only) → api router → static/SPA fallback,
   * wrapped in a top-level try/catch that maps ValidationError → 400 and anything else → 500.
   */
  export function createFetchHandler(
    db: Database,
    config: AppConfig,
  ): (req: Request) => Promise<Response> {
    return async (req: Request): Promise<Response> => {
      try {
        if (isApiRequest(req)) {
          const unauthorized = checkAuth(req, config);
          if (unauthorized) return unauthorized;
        }
        const apiRes = await handleApi(db, req);
        if (apiRes) return apiRes;
        return await serveStatic(req, config);
      } catch (err) {
        if (err instanceof ValidationError) {
          return errorResponse(err.message, 400);
        }
        return errorResponse('internal', 500);
      }
    };
  }

  if (import.meta.main) {
    const config = loadConfig();
    const db = openDb(config.dbPath);
    const server = Bun.serve({
      port: config.port,
      hostname: '0.0.0.0',
      fetch: createFetchHandler(db, config),
      error() {
        return errorResponse('internal', 500);
      },
    });
    console.log(`Grid Coloring Book server listening on http://${server.hostname}:${server.port}`);
  }
  ```

- [ ] **Step 4: Run the test and watch it PASS.**
  Command:
  ```
  bun test server/index.test.ts
  ```
  Expected: bun:test summary with `7 pass`, `0 fail`, exit 0.

  Then type-check the server project (from `../knowledge/typecheck.md`):
  ```
  bunx tsc -p tsconfig.server.json --noEmit
  ```
  Expected: no output, exit 0.

- [ ] **Step 5: Commit ONLY this task's files.**
  ```
  git add server/index.ts server/index.test.ts
  git commit -m "feat(server): composition root wiring auth + api + static fetch handler

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```
  (Work happens on `feat/bun-server`; never commit to `master`. Do NOT `git add -A`.)

## Acceptance Criteria
- [ ] `server/index.ts` exports `createFetchHandler(db: Database, config: AppConfig): (req: Request) => Promise<Response>` — matches `shared/interfaces.md` exactly.
- [ ] The listening `Bun.serve` call is gated by `if (import.meta.main)` and binds `hostname: '0.0.0.0'` on `config.port`; importing the module in a test does NOT start a server.
- [ ] `checkAuth` is applied to `/api/*` requests only; static/SPA routes are never guarded.
- [ ] Request routing order is auth → `handleApi` → `serveStatic`, with `null` from `handleApi` falling through to static.
- [ ] The top-level `catch` maps `ValidationError` → `400` and every other throw → `500`, both with a JSON `{ error: string }` body and `Content-Type: application/json`; no stack trace is leaked.
- [ ] `bun test server/index.test.ts` passes (7 tests, exit 0).
- [ ] `bunx tsc -p tsconfig.server.json --noEmit` passes (no output, exit 0).
- [ ] All imports within `server/` are relative; shared types come via `../shared/types`; `Database` comes from `bun:sqlite`.
- [ ] No files outside Scope (`server/index.ts`, `server/index.test.ts`) are modified.
