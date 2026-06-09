# Task T10: Static file serving

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md, ../knowledge/run-server-tests.md, ../knowledge/commit.md

## Dependencies
- Depends on: T03 (`server/config.ts` — provides the `AppConfig` type imported by this task)
- Depended on by: T12 (`server/index.ts` composition root calls `serveStatic` as the fall-through after `handleApi`)

## Scope
**Files:**
- Create: `server/static.ts`
- Test: `server/static.test.ts`

**BOUNDARY — you MUST NOT modify any files outside this list.**
Do NOT touch `server/config.ts`, `tsconfig.server.json`, `package.json`, or any other file. They are
owned by other tasks and already exist by the time this task runs.

## Positive Constraints (DO)
- Match `shared/interfaces.md` exactly: `export function serveStatic(req: Request, config: AppConfig): Promise<Response>;`.
- Import the config type as a type-only import: `import type { AppConfig } from './config';` (relative import within `server/`; `verbatimModuleSyntax` requires `import type`).
- Use `node:path`'s `join` to build filesystem paths from `config.staticDir` + the request pathname.
- Use `Bun.file(...)` to open files; `await file.exists()` to test presence; `new Response(file)` to stream
  (Bun.file sets `Content-Type` automatically from the extension).
- Map a request for `/` to `index.html`.
- SPA fallback: when the requested file does not exist, serve `index.html` from `config.staticDir`.
- When `index.html` itself is missing, return a `404` `Response`.
- Sanitize the pathname: reject any path containing `..` (path traversal) by treating it as a miss → SPA fallback.
- Decode the URL pathname (`decodeURIComponent`) before joining, so percent-encoded paths resolve correctly,
  and apply the `..` check to the decoded value.
- Server tests run under `bun test` (this module is Bun-only: `Bun.file`).

## Negative Constraints (DO NOT)
- DO NOT import from `bun:sqlite`, React, or any `src/*` / `~/*` module — `static.ts` knows nothing about DB or DOM.
- DO NOT add CORS headers, auth logic, or `/api` handling here — that is auth.ts / routes / the composition root.
- DO NOT use Node's `fs` module — use `Bun.file` per the spec (§3 / interfaces).
- DO NOT use Vitest for this module — it imports `Bun.file`; use `bun test` (see `../knowledge/run-server-tests.md`).
- DO NOT hardcode `./dist` — always read the directory from `config.staticDir` (tests pass a temp dir).
- DO NOT write outside the temp directory in tests; clean up created temp files best-effort.

## Implementation Steps

- [ ] **Step 1: Write the failing test `server/static.test.ts`.**
  Full test code:

```typescript
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { serveStatic } from './static';
import type { AppConfig } from './config';

function makeConfig(staticDir: string): AppConfig {
  return { port: 47174, dbPath: ':memory:', staticDir, authToken: null };
}

describe('serveStatic', () => {
  let dir: string;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'gcb-static-'));
    await Bun.write(join(dir, 'index.html'), '<!doctype html><title>GCB</title>');
    await Bun.write(join(dir, 'app.js'), 'console.log("hi");');
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('should serve an existing asset with 200 when the file is present', async () => {
    const res = await serveStatic(new Request('http://x/app.js'), makeConfig(dir));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('console.log("hi");');
  });

  it('should serve index.html when the request path is /', async () => {
    const res = await serveStatic(new Request('http://x/'), makeConfig(dir));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<title>GCB</title>');
  });

  it('should fall back to index.html with 200 when the path is an unknown SPA route', async () => {
    const res = await serveStatic(new Request('http://x/gallery/unknown'), makeConfig(dir));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<title>GCB</title>');
  });

  it('should fall back to index.html when the path contains .. traversal', async () => {
    const res = await serveStatic(new Request('http://x/../secret'), makeConfig(dir));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<title>GCB</title>');
  });

  it('should return 404 when no file matches and index.html is missing', async () => {
    const emptyDir = mkdtempSync(join(tmpdir(), 'gcb-static-empty-'));
    try {
      const res = await serveStatic(new Request('http://x/missing'), makeConfig(emptyDir));
      expect(res.status).toBe(404);
    } finally {
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });
});
```

- [ ] **Step 2: Run the test and expect FAIL.**
  Command (from `../knowledge/run-server-tests.md`):
  ```
  bun test server/static.test.ts
  ```
  Expected: the run FAILS because `server/static.ts` does not exist yet — Bun reports a module
  resolution error like `Cannot find module './static' from '.../server/static.test.ts'` (or, once the
  file exists but is empty, `serveStatic is not a function`). Exit code is non-zero.

- [ ] **Step 3: Implement `server/static.ts` (minimal, complete).**
  Full code:

```typescript
import { join } from 'node:path';
import type { AppConfig } from './config';

const INDEX_HTML = 'index.html';

/**
 * Serves a file from config.staticDir matching the request path. Falls back to index.html (SPA)
 * for `/`, unknown routes, and any traversal attempt; returns 404 only when index.html is absent.
 * Uses Bun.file, which sets Content-Type from the file extension.
 */
export async function serveStatic(req: Request, config: AppConfig): Promise<Response> {
  const { pathname } = new URL(req.url);
  const decoded = decodeURIComponent(pathname);
  const relative = decoded === '/' ? INDEX_HTML : decoded.replace(/^\/+/, '');

  // Reject path traversal: treat as a miss so we fall through to the SPA index.
  if (!relative.includes('..')) {
    const file = Bun.file(join(config.staticDir, relative));
    if (await file.exists()) {
      return new Response(file);
    }
  }

  const index = Bun.file(join(config.staticDir, INDEX_HTML));
  if (await index.exists()) {
    return new Response(index);
  }

  return new Response(JSON.stringify({ error: 'Not found' }), {
    status: 404,
    headers: { 'Content-Type': 'application/json' },
  });
}
```

- [ ] **Step 4: Run the test and expect PASS.**
  Command:
  ```
  bun test server/static.test.ts
  ```
  Expected: bun:test summary with all 5 tests passing, exit 0 (e.g. `5 pass`, `0 fail`).

  Then type-check the server tree (from `../knowledge/typecheck.md`):
  ```
  bunx tsc -p tsconfig.server.json --noEmit
  ```
  Expected: no output, exit 0.

- [ ] **Step 5: Commit ONLY this task's files.**
  ```
  git add server/static.ts server/static.test.ts
  git commit -m "feat(server): serve dist/ with SPA fallback via Bun.file

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```
  Do NOT `git add -A` / `git add .` — there is unrelated in-flight work in the tree.

## Acceptance Criteria
- [ ] `server/static.ts` exports `serveStatic(req: Request, config: AppConfig): Promise<Response>` — matches `shared/interfaces.md` exactly.
- [ ] `AppConfig` is imported type-only from `'./config'` (relative import within `server/`).
- [ ] `/` and unknown SPA routes serve `index.html` (200); `..` traversal falls through to the SPA index, never escapes `staticDir`.
- [ ] An existing asset (`/app.js`) is served with status 200 and correct body; `Bun.file` sets its Content-Type.
- [ ] When the matched file is absent AND `index.html` is missing, the response is `404`.
- [ ] `bun test server/static.test.ts` passes (5 tests, exit 0).
- [ ] `bunx tsc -p tsconfig.server.json --noEmit` passes (exit 0).
- [ ] No files outside Scope (`server/static.ts`, `server/static.test.ts`) were modified.
