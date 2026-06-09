# Task T03: Server config

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md (server type-check), ../knowledge/run-server-tests.md (bun test), ../knowledge/commit.md

## Dependencies
- Depends on: none
- Depended on by: T07 (auth.ts consumes `AppConfig`), T10 (static.ts consumes `AppConfig`), T12 (index.ts consumes `AppConfig` + `loadConfig`)

## Scope
**Files:**
- Create: `server/config.ts`
- Create (Test): `server/config.test.ts`

**BOUNDARY — you MUST NOT modify any files outside this list.**
Do not create `tsconfig.server.json`, edit `package.json`, add deps, or touch `shared/types.ts` — those belong to other tasks/waves. This task only adds the two `server/config*.ts` files. If `bunx tsc -p tsconfig.server.json --noEmit` fails *solely* because `tsconfig.server.json` does not exist yet, that is acceptable for this task (the server tsconfig is introduced in the tooling wave); the authoritative gate for T03 is that `bun test server/config.test.ts` passes.

## Positive Constraints (DO)
- Implement `AppConfig` and `loadConfig` EXACTLY as in `../shared/interfaces.md` ("Config — `server/config.ts`").
- `loadConfig(env?: Record<string, string | undefined>)` defaults its `env` parameter to `Bun.env` so production code calls `loadConfig()` with no args and reads the process environment.
- Defaults when a var is unset: `port` 47174, `dbPath` `"./data/gcb.sqlite"`, `staticDir` `"./dist"`, `authToken` `null`.
- Parse `GCB_PORT` as a base-10 integer; accept only an integer in the inclusive range `1..65535`. On a non-numeric value, a non-integer (e.g. `"80.5"`), or out-of-range value, `throw new Error(...)` with a message that names the variable and the offending value.
- `GCB_DB_PATH` → `dbPath`; `GCB_STATIC_DIR` → `staticDir`. Use the provided value when present and non-empty; otherwise the default.
- `GCB_AUTH_TOKEN`: trim surrounding whitespace; an empty (after trim) or `undefined` value yields `authToken: null`; a non-empty value yields the trimmed string.
- Tests pass an explicit `env` object to `loadConfig` (e.g. `loadConfig({})`, `loadConfig({ GCB_PORT: '3000' })`) and NEVER rely on the real `Bun.env`, so they are deterministic regardless of the machine's environment.
- Use relative/shared import conventions for server code (this file imports nothing from `shared/` — it has no dependencies).

## Negative Constraints (DO NOT)
- DO NOT read `process.env` directly; the only environment source is the `env` parameter (defaulting to `Bun.env`).
- DO NOT add `dotenv` or any dependency; Bun auto-loads `.env`.
- DO NOT use `parseInt` without a validity guard — a bare `parseInt("80abc")` returns `80`, which must be REJECTED. Validate that the entire string is a base-10 integer.
- DO NOT silently clamp or coerce an invalid port; throw.
- DO NOT export anything beyond `AppConfig` (type) and `loadConfig` (function).
- DO NOT use `~/*` or `shared/*` path aliases in server code (server uses relative imports; this file needs none).

## Implementation Steps

- [ ] **Step 1: Write the failing test file** at `server/config.test.ts` with the FULL contents below.

```ts
import { describe, it, expect } from 'bun:test';
import { loadConfig } from './config';

describe('loadConfig', () => {
  it('should return all defaults when env is empty', () => {
    const config = loadConfig({});
    expect(config).toEqual({
      port: 47174,
      dbPath: './data/gcb.sqlite',
      staticDir: './dist',
      authToken: null,
    });
  });

  it('should read provided values for every variable', () => {
    const config = loadConfig({
      GCB_PORT: '3000',
      GCB_DB_PATH: '/var/lib/gcb/data.sqlite',
      GCB_STATIC_DIR: '/srv/gcb/dist',
      GCB_AUTH_TOKEN: 's3cret',
    });
    expect(config).toEqual({
      port: 3000,
      dbPath: '/var/lib/gcb/data.sqlite',
      staticDir: '/srv/gcb/dist',
      authToken: 's3cret',
    });
  });

  it('should accept the lowest and highest valid ports', () => {
    expect(loadConfig({ GCB_PORT: '1' }).port).toBe(1);
    expect(loadConfig({ GCB_PORT: '65535' }).port).toBe(65535);
  });

  it('should throw when GCB_PORT is non-numeric', () => {
    expect(() => loadConfig({ GCB_PORT: 'abc' })).toThrow(/GCB_PORT/);
  });

  it('should throw when GCB_PORT is a partially-numeric string', () => {
    expect(() => loadConfig({ GCB_PORT: '80abc' })).toThrow(/GCB_PORT/);
  });

  it('should throw when GCB_PORT is not an integer', () => {
    expect(() => loadConfig({ GCB_PORT: '80.5' })).toThrow(/GCB_PORT/);
  });

  it('should throw when GCB_PORT is below 1', () => {
    expect(() => loadConfig({ GCB_PORT: '0' })).toThrow(/GCB_PORT/);
  });

  it('should throw when GCB_PORT is above 65535', () => {
    expect(() => loadConfig({ GCB_PORT: '65536' })).toThrow(/GCB_PORT/);
  });

  it('should include the offending value in the port error message', () => {
    expect(() => loadConfig({ GCB_PORT: '99999' })).toThrow(/99999/);
  });

  it('should default authToken to null when GCB_AUTH_TOKEN is unset', () => {
    expect(loadConfig({}).authToken).toBeNull();
  });

  it('should treat an empty or whitespace-only GCB_AUTH_TOKEN as null', () => {
    expect(loadConfig({ GCB_AUTH_TOKEN: '' }).authToken).toBeNull();
    expect(loadConfig({ GCB_AUTH_TOKEN: '   ' }).authToken).toBeNull();
  });

  it('should trim a set GCB_AUTH_TOKEN', () => {
    expect(loadConfig({ GCB_AUTH_TOKEN: '  tok  ' }).authToken).toBe('tok');
  });

  it('should fall back to default paths when given empty strings', () => {
    const config = loadConfig({ GCB_DB_PATH: '', GCB_STATIC_DIR: '' });
    expect(config.dbPath).toBe('./data/gcb.sqlite');
    expect(config.staticDir).toBe('./dist');
  });
});
```

- [ ] **Step 2: Run the test and expect it to FAIL** (module `./config` does not exist yet).
  - Command: `bun test server/config.test.ts`
  - Expected: the run errors out — Bun reports it cannot resolve the import `./config` (e.g. `error: Cannot find module './config'`), so no tests pass (0 pass). This confirms the test is wired and red.

- [ ] **Step 3: Create `server/config.ts`** with the FULL contents below (minimal implementation satisfying the test + frozen interface).

```ts
export type AppConfig = {
  port: number; // 1..65535
  dbPath: string; // e.g. "./data/gcb.sqlite" or ":memory:"
  staticDir: string; // e.g. "./dist"
  authToken: string | null; // null => auth disabled
};

const DEFAULT_PORT = 47174;
const DEFAULT_DB_PATH = './data/gcb.sqlite';
const DEFAULT_STATIC_DIR = './dist';

const MIN_PORT = 1;
const MAX_PORT = 65535;

/**
 * Parse a port string into a validated integer in [MIN_PORT, MAX_PORT].
 * Rejects non-numeric, partially-numeric, non-integer, and out-of-range values.
 */
function parsePort(raw: string): number {
  // Require the entire trimmed string to be a base-10 integer (no decimals,
  // no trailing junk). Number() of "80abc" is NaN; Number() of "80.5" is 80.5.
  const trimmed = raw.trim();
  const value = Number(trimmed);
  if (trimmed === '' || !Number.isInteger(value)) {
    throw new Error(
      `Invalid GCB_PORT: ${JSON.stringify(raw)} is not an integer.`,
    );
  }
  if (value < MIN_PORT || value > MAX_PORT) {
    throw new Error(
      `Invalid GCB_PORT: ${value} is out of range (${MIN_PORT}..${MAX_PORT}).`,
    );
  }
  return value;
}

/**
 * Build an AppConfig from the given environment map.
 * Defaults to Bun.env so callers in production use `loadConfig()` with no args.
 */
export function loadConfig(env: Record<string, string | undefined> = Bun.env): AppConfig {
  const rawPort = env.GCB_PORT;
  const port = rawPort === undefined || rawPort.trim() === '' ? DEFAULT_PORT : parsePort(rawPort);

  const rawDbPath = env.GCB_DB_PATH;
  const dbPath = rawDbPath && rawDbPath.length > 0 ? rawDbPath : DEFAULT_DB_PATH;

  const rawStaticDir = env.GCB_STATIC_DIR;
  const staticDir = rawStaticDir && rawStaticDir.length > 0 ? rawStaticDir : DEFAULT_STATIC_DIR;

  const rawToken = env.GCB_AUTH_TOKEN?.trim();
  const authToken = rawToken && rawToken.length > 0 ? rawToken : null;

  return { port, dbPath, staticDir, authToken };
}
```

  > Note on `Bun.env`: under `bun test` (Step 2/4) the global `Bun` is available, so the default-parameter reference type-checks and runs. The tests never trigger the default (they always pass an explicit `env`), so the default is only exercised in production via `loadConfig()`.

- [ ] **Step 4: Run the test and expect it to PASS.**
  - Command: `bun test server/config.test.ts`
  - Expected: bun:test summary with all assertions passing (e.g. `13 pass`, `0 fail`), exit 0.

- [ ] **Step 5: Commit ONLY this task's two files.**
  - Commands:
    ```
    git add server/config.ts server/config.test.ts
    git commit -m "feat(server): add env-validated AppConfig loader

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
    ```
  - Do NOT use `git add -A`/`git add .` (unrelated in-flight work — KB `INDEX.md` files, `CLAUDE.md` edits — must stay unstaged). Commit on the `feat/bun-server` branch, never `master`.

## Acceptance Criteria
- [ ] `server/config.ts` exports `type AppConfig` and `function loadConfig(env?: Record<string, string | undefined>): AppConfig` — signatures match `../shared/interfaces.md` exactly (no extra exports).
- [ ] `loadConfig({})` returns `{ port: 47174, dbPath: './data/gcb.sqlite', staticDir: './dist', authToken: null }`.
- [ ] Provided `GCB_PORT`/`GCB_DB_PATH`/`GCB_STATIC_DIR`/`GCB_AUTH_TOKEN` values are read correctly; empty path strings fall back to defaults.
- [ ] `GCB_PORT` that is non-numeric, partially-numeric (`"80abc"`), non-integer (`"80.5"`), `< 1`, or `> 65535` causes `loadConfig` to throw an `Error` whose message names `GCB_PORT` and includes the offending value.
- [ ] `GCB_AUTH_TOKEN` is trimmed; unset / empty / whitespace-only yields `authToken: null`; a non-empty value yields the trimmed string.
- [ ] `loadConfig()` (no args) defaults its `env` to `Bun.env` (read from the parameter default only; `process.env` is never read directly).
- [ ] `bun test server/config.test.ts` passes (all tests, exit 0).
- [ ] No files outside Scope (`server/config.ts`, `server/config.test.ts`) were created or modified.
- [ ] Commit staged exactly those two files with the conventional-commit message + co-author trailer, on `feat/bun-server`.
