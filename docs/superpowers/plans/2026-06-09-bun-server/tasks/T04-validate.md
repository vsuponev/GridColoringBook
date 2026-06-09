# Task T04: Document validation (zod)

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md (type-check), ../knowledge/run-server-tests.md (server test runner), ../knowledge/commit.md (commit + co-author trailer)
- Spec: ../../../specs/2026-06-09-bun-server-backend-design.md §6 (Validation: zod schema mirroring `Document`), §9 (Error handling — zod failure → `400`)

## Dependencies
- Depends on:
  - **T01** — adds `zod` (runtime dep, v4.x) to `package.json`, runs `bun install`, and creates `tsconfig.server.json` (Bun types, no DOM lib). Without it `import { z } from 'zod'` will not resolve and `bunx tsc -p tsconfig.server.json --noEmit` cannot run.
  - **T02** — relocates `StoredDrawing` into `shared/types.ts`. T04 itself only imports the **already-existing** `Document` type from `../shared/types`, so it does not strictly need `StoredDrawing`, but it must run after the `shared/types.ts` / `server/` groundwork exists.
- Depended on by:
  - **T11** (`server/routes/drawings.ts`) — calls `validateDocument(...)` on every `POST`/`PUT` body and maps a thrown `ValidationError` to `400 { error }`.

## Scope
**Files:**
- Create: `server/validate.ts`
- Create (Test): `server/validate.test.ts`

**BOUNDARY — you MUST NOT modify any files outside this list.** In particular: do NOT edit `package.json`, `tsconfig.server.json`, `shared/types.ts`, or any other `server/*` file (those belong to T01/T02 and sibling tasks). There is unrelated in-flight work in the tree (KB `INDEX.md` files, `CLAUDE.md` edits) — never stage it.

## Positive Constraints (DO)
- Use `import { z } from 'zod'` (zod v4.x, installed by T01).
- Import the canonical type with `import type { Document } from '../shared/types'` (relative import; the `~`/`shared` aliases do NOT exist under `tsconfig.server.json`).
- Build the schema to mirror `Document` **exactly**:
  - `version`: literal `1`
  - `title`: string
  - `cols` / `rows`: integer, `>= 1` and `<= 256`
  - `palette`: array of `{ name: string; rgb: string }` where `rgb` matches `/^#[0-9a-f]{6}$/`
  - `cells`: record of string key → integer value (`z.record(z.string(), z.number().int())`)
- `validateDocument(input: unknown): Document` — on success return the parsed value typed as `Document`; on failure throw a `ValidationError` whose message is a human-readable string derived from the zod issue(s).
- `export class ValidationError extends Error {}` — set `this.name = 'ValidationError'` in the constructor so logs/serialization read clearly.
- Test under the **Bun** test runner (`bun test server/validate.test.ts`), using `describe`/`it`/`expect` from `'bun:test'`.
- Build test fixtures via a small **local factory** in the test file that imports `Document` from `../shared/types` (per conventions.md — no ad-hoc object literals that drift as the type evolves).

## Negative Constraints (DO NOT)
- DO NOT import React, DOM globals, `~/*`, or `shared/*` alias paths (server code is relative-import only).
- DO NOT import `bun:sqlite` or any DB/HTTP module — `validate.ts` is a pure function with no I/O.
- DO NOT use `schema.parse(...)` (which throws a raw `ZodError`) as the public throw path; use `safeParse` and convert to `ValidationError` so callers can `instanceof ValidationError` reliably.
- DO NOT leak raw `ZodError` objects or stack traces out of `validateDocument`.
- DO NOT run `tsc` without `--noEmit` (emitting `.js` shadows breaks Vite — see ../knowledge/typecheck.md).
- DO NOT use Vitest for this file, and DO NOT `git add -A` / `git add .`.

## Implementation Steps

- [ ] **Step 1: Write the failing test file** `server/validate.test.ts` with the FULL contents below. It defines a local `Document` factory and asserts the happy path plus four rejection cases, all using `expect(() => validateDocument(bad)).toThrow(ValidationError)`.

```typescript
import { describe, it, expect } from 'bun:test';
import type { Document } from '../shared/types';
import { validateDocument, ValidationError } from './validate';

/** Minimal valid-Document factory; override individual fields per test. */
function makeDoc(overrides: Partial<Document> = {}): Document {
  return {
    version: 1,
    title: 'Test',
    cols: 4,
    rows: 4,
    palette: [
      { name: 'black', rgb: '#000000' },
      { name: 'red', rgb: '#ff0000' },
    ],
    cells: { '0,0': 0, '1,2': 1 },
    ...overrides,
  };
}

describe('validateDocument', () => {
  it('should return the value typed as Document when input is valid', () => {
    const doc = makeDoc();
    const result = validateDocument(doc);
    expect(result).toEqual(doc);
    expect(result.version).toBe(1);
  });

  it('should accept an empty cells map and an empty title', () => {
    const doc = makeDoc({ cells: {}, title: '' });
    expect(validateDocument(doc)).toEqual(doc);
  });

  it('should throw ValidationError when version is missing', () => {
    const bad = makeDoc();
    delete (bad as Partial<Document>).version;
    expect(() => validateDocument(bad)).toThrow(ValidationError);
  });

  it('should throw ValidationError when version is not 1', () => {
    const bad = { ...makeDoc(), version: 2 };
    expect(() => validateDocument(bad)).toThrow(ValidationError);
  });

  it('should throw ValidationError when a palette rgb is not #rrggbb', () => {
    const bad = makeDoc({ palette: [{ name: 'bad', rgb: 'red' }] });
    expect(() => validateDocument(bad)).toThrow(ValidationError);
  });

  it('should throw ValidationError when an rgb uses uppercase hex', () => {
    const bad = makeDoc({ palette: [{ name: 'up', rgb: '#FF0000' }] });
    expect(() => validateDocument(bad)).toThrow(ValidationError);
  });

  it('should throw ValidationError when cols is negative', () => {
    const bad = makeDoc({ cols: -1 });
    expect(() => validateDocument(bad)).toThrow(ValidationError);
  });

  it('should throw ValidationError when cols exceeds 256', () => {
    const bad = makeDoc({ cols: 257 });
    expect(() => validateDocument(bad)).toThrow(ValidationError);
  });

  it('should throw ValidationError when a cell value is not an integer', () => {
    const bad = makeDoc({ cells: { '0,0': 1.5 } as Document['cells'] });
    expect(() => validateDocument(bad)).toThrow(ValidationError);
  });

  it('should throw ValidationError when input is not an object', () => {
    expect(() => validateDocument(null)).toThrow(ValidationError);
    expect(() => validateDocument('nope')).toThrow(ValidationError);
  });

  it('should produce a non-empty human-readable message on failure', () => {
    let caught: unknown;
    try {
      validateDocument({ ...makeDoc(), version: 2 });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ValidationError);
    expect((caught as Error).message.length).toBeGreaterThan(0);
    expect((caught as Error).name).toBe('ValidationError');
  });
});
```

- [ ] **Step 2: Run the test and expect FAIL.** `server/validate.ts` does not exist yet, so the import cannot resolve.

  Command:
  ```
  bun test server/validate.test.ts
  ```
  Expected: the run fails to load the test — an error resolving `./validate` (e.g. `error: Cannot find module './validate'`), bun:test reports 0 passing / the file errored, exit code non-zero.

- [ ] **Step 3: Implement** `server/validate.ts` with the FULL contents below (minimal, complete).

```typescript
import { z } from 'zod';
import type { Document } from '../shared/types';

/** Thrown by validateDocument when the input does not match the Document schema. */
export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

const PaletteColorSchema = z.object({
  name: z.string(),
  rgb: z.string().regex(/^#[0-9a-f]{6}$/),
});

const DocumentSchema = z.object({
  version: z.literal(1),
  title: z.string(),
  cols: z.number().int().min(1).max(256),
  rows: z.number().int().min(1).max(256),
  palette: z.array(PaletteColorSchema),
  cells: z.record(z.string(), z.number().int()),
});

/** Build a single human-readable line from the zod issues. */
function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.join('.');
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join('; ');
}

/**
 * Validate an arbitrary parsed-JSON value against the Document schema.
 * Returns the value typed as Document on success; throws ValidationError otherwise.
 * This is the server's trust boundary for incoming POST/PUT payloads.
 */
export function validateDocument(input: unknown): Document {
  const result = DocumentSchema.safeParse(input);
  if (!result.success) {
    throw new ValidationError(formatIssues(result.error));
  }
  return result.data as Document;
}
```

- [ ] **Step 4: Run the test and expect PASS.**

  Command:
  ```
  bun test server/validate.test.ts
  ```
  Expected: bun:test summary with all tests passing (12 `it` cases across the `validateDocument` describe block), 0 failures, exit code 0.

  Then type-check the server tree:
  ```
  bunx tsc -p tsconfig.server.json --noEmit
  ```
  Expected: no output, exit 0.

- [ ] **Step 5: Commit ONLY this task's files** (explicit paths; never `git add -A`). Work happens on the `feat/bun-server` branch.

  ```
  git add server/validate.ts server/validate.test.ts
  git commit -m "feat(server): zod Document validation as the API trust boundary

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```

## Acceptance Criteria
- [ ] `server/validate.ts` exports `class ValidationError extends Error {}` and `function validateDocument(input: unknown): Document` — signatures match shared/interfaces.md exactly (the §"Validation — `server/validate.ts`" block).
- [ ] The zod schema mirrors `Document`: `version` literal `1`; `title` string; `cols`/`rows` integer in `[1, 256]`; `palette` array of `{ name: string; rgb: /^#[0-9a-f]{6}$/ }`; `cells` is `z.record(z.string(), z.number().int())`.
- [ ] `validateDocument` returns the value typed as `Document` on success and throws `ValidationError` (never a raw `ZodError`) on failure, with a non-empty human-readable message.
- [ ] `validate.ts` has no I/O and no React/DOM/`bun:sqlite`/HTTP imports; shared type is imported via `import type { Document } from '../shared/types'` (relative).
- [ ] `bun test server/validate.test.ts` passes with exit 0; tests use `bun:test` and a local `Document` factory.
- [ ] `bunx tsc -p tsconfig.server.json --noEmit` produces no output (exit 0).
- [ ] No files outside Scope (`server/validate.ts`, `server/validate.test.ts`) are modified; commit stages only those two by explicit path and ends with the co-author trailer on branch `feat/bun-server`.
