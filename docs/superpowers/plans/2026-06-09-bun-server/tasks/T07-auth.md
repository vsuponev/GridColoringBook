# Task T07: Auth guard

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md (server type-check), ../knowledge/run-server-tests.md (bun test), ../knowledge/commit.md (commit + co-author trailer)
- Spec: ../../../specs/2026-06-09-bun-server-backend-design.md §8 (Auth)

## Dependencies
- Depends on: T03 (`server/config.ts` exports `AppConfig`)
- Depended on by: T12 (`server/index.ts` composition root calls `checkAuth`)

## Scope
**Files:**
- Create: `server/auth.ts`
- Test: `server/auth.test.ts`

**BOUNDARY — you MUST NOT modify any files outside this list.** In particular do NOT touch `server/config.ts`,
`server/index.ts`, `server/routes/drawings.ts`, `tsconfig.server.json`, or any client file.

## Positive Constraints (DO)
- Match the FROZEN signature verbatim: `export function checkAuth(req: Request, config: AppConfig): Response | null;`.
- `import type { AppConfig } from './config';` (type-only; `verbatimModuleSyntax` is on).
- `import { timingSafeEqual } from 'node:crypto';` — Bun provides `node:crypto`.
- Use a **constant-time** comparison (`timingSafeEqual`) over `Buffer`s of equal length.
- Treat length mismatch (and missing/malformed header) as unauthorized — never feed unequal-length buffers
  to `timingSafeEqual` (it throws on length mismatch).
- 401 body is JSON `{ error: 'unauthorized' }` with `content-type: application/json`.
- Return `null` (not a `Response`) when auth is disabled or the token matches.
- Relative import for `./config`; shared types are not needed here.

## Negative Constraints (DO NOT)
- DO NOT use `===` / `==` to compare the token (timing leak — spec §13).
- DO NOT read env directly; auth is a pure function of `(req, config)`.
- DO NOT import from `~/*` or `shared/*` aliases (server uses relative imports).
- DO NOT guard non-API routes here — `checkAuth` is content-agnostic; T12 decides where to apply it.
- DO NOT add a default export.
- DO NOT log the token or include it in any response.

## Implementation Steps

- [ ] **Step 1: Write the failing test** — create `server/auth.test.ts` with the FULL content below.

```typescript
import { describe, it, expect } from 'bun:test';
import { checkAuth } from './auth';
import type { AppConfig } from './config';

function makeConfig(authToken: string | null): AppConfig {
  return { port: 47174, dbPath: ':memory:', staticDir: './dist', authToken };
}

function makeRequest(authHeader?: string): Request {
  const headers: Record<string, string> = {};
  if (authHeader !== undefined) headers['authorization'] = authHeader;
  return new Request('http://localhost/api/drawings', { headers });
}

describe('checkAuth', () => {
  it('should return null when authToken is null (auth disabled)', () => {
    const result = checkAuth(makeRequest(), makeConfig(null));
    expect(result).toBeNull();
  });

  it('should return null even with a bogus header when auth is disabled', () => {
    const result = checkAuth(makeRequest('Bearer anything'), makeConfig(null));
    expect(result).toBeNull();
  });

  it('should return 401 when token is set but the Authorization header is absent', async () => {
    const result = checkAuth(makeRequest(), makeConfig('s3cret'));
    expect(result).not.toBeNull();
    expect(result!.status).toBe(401);
    expect(result!.headers.get('content-type')).toBe('application/json');
    expect(await result!.json()).toEqual({ error: 'unauthorized' });
  });

  it('should return 401 when the header is present but not a Bearer scheme', () => {
    const result = checkAuth(makeRequest('s3cret'), makeConfig('s3cret'));
    expect(result).not.toBeNull();
    expect(result!.status).toBe(401);
  });

  it('should return 401 when the bearer token is wrong', async () => {
    const result = checkAuth(makeRequest('Bearer wrong'), makeConfig('s3cret'));
    expect(result).not.toBeNull();
    expect(result!.status).toBe(401);
    expect(await result!.json()).toEqual({ error: 'unauthorized' });
  });

  it('should return 401 when the token length differs (no timingSafeEqual throw)', () => {
    const result = checkAuth(makeRequest('Bearer short'), makeConfig('a-much-longer-token'));
    expect(result).not.toBeNull();
    expect(result!.status).toBe(401);
  });

  it('should return null when the correct Bearer token is supplied', () => {
    const result = checkAuth(makeRequest('Bearer s3cret'), makeConfig('s3cret'));
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test and expect FAIL** — `server/auth.ts` does not exist yet.

  Command:
  ```
  bun test server/auth.test.ts
  ```
  Expected: the run fails to resolve the import (`Cannot find module './auth'` / module-not-found error),
  so 0 tests pass and the process exits non-zero (exit 1). This confirms the test is wired to the not-yet-written module.

- [ ] **Step 3: Implement `server/auth.ts`** — create the file with the FULL content below.

```typescript
import { timingSafeEqual } from 'node:crypto';
import type { AppConfig } from './config';

const UNAUTHORIZED_BODY = JSON.stringify({ error: 'unauthorized' });

function unauthorized(): Response {
  return new Response(UNAUTHORIZED_BODY, {
    status: 401,
    headers: { 'content-type': 'application/json' },
  });
}

/**
 * Optional bearer guard. If `config.authToken` is null, auth is disabled and this returns null.
 * Otherwise the request must carry `Authorization: Bearer <token>` matching `config.authToken`,
 * compared in constant time. Returns a 401 Response on any mismatch/absence, or null when allowed.
 */
export function checkAuth(req: Request, config: AppConfig): Response | null {
  if (config.authToken === null) return null;

  const header = req.headers.get('authorization');
  if (header === null) return unauthorized();

  const prefix = 'Bearer ';
  if (!header.startsWith(prefix)) return unauthorized();
  const presented = header.slice(prefix.length);

  const expectedBuf = Buffer.from(config.authToken);
  const presentedBuf = Buffer.from(presented);

  // timingSafeEqual throws on unequal lengths; reject length mismatch before comparing.
  if (presentedBuf.length !== expectedBuf.length) return unauthorized();
  if (!timingSafeEqual(presentedBuf, expectedBuf)) return unauthorized();

  return null;
}
```

- [ ] **Step 4: Run the test and expect PASS.**

  Command:
  ```
  bun test server/auth.test.ts
  ```
  Expected: bun:test summary with all 7 tests passing (`7 pass, 0 fail`), exit 0.

  Then type-check the server project:
  ```
  bunx tsc -p tsconfig.server.json --noEmit
  ```
  Expected: no output, exit 0.

- [ ] **Step 5: Commit ONLY this task's files.**

  ```
  git add server/auth.ts server/auth.test.ts
  git commit -m "feat(server): add optional constant-time bearer auth guard

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```
  (On branch `feat/bun-server`. Do NOT `git add -A` — unrelated KB/CLAUDE.md work is in the tree.)

## Acceptance Criteria
- [ ] `server/auth.ts` exports `checkAuth(req: Request, config: AppConfig): Response | null` — matches `shared/interfaces.md` §Auth exactly.
- [ ] Returns `null` when `config.authToken === null` (auth disabled), regardless of any header.
- [ ] Returns a `401` JSON `{ error: 'unauthorized' }` Response (`content-type: application/json`) when the
      token is set and the header is absent, non-Bearer, length-mismatched, or wrong.
- [ ] Returns `null` when a correct `Authorization: Bearer <token>` is presented.
- [ ] Comparison uses `timingSafeEqual` (constant-time); unequal lengths short-circuit to 401 (no throw).
- [ ] Uses `import type { AppConfig } from './config'` and `import { timingSafeEqual } from 'node:crypto'` (relative imports; no path aliases).
- [ ] `bun test server/auth.test.ts` passes (7/7), exit 0.
- [ ] `bunx tsc -p tsconfig.server.json --noEmit` is clean, exit 0.
- [ ] No files outside Scope modified.
