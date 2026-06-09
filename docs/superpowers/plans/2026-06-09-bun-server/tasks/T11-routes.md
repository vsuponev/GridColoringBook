# Task T11: Drawings API router

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md (type-check), ../knowledge/run-server-tests.md (server `bun test`), ../knowledge/commit.md (commit)

## Dependencies
- Depends on: T04 (`server/validate.ts` — `validateDocument`, `ValidationError`), T06 (`server/db.ts` — `listDrawingsMeta`, `getDrawingRow`, `insertDrawing`, `updateDrawing`, `deleteDrawingRow`), T02 (`shared/types.ts` — `Document`, `DrawingMeta`, `StoredDrawing`)
- Depended on by: T12 (`server/index.ts` composition root imports `handleApi`)

## Scope
**Files:**
- Create: `server/routes/drawings.ts`
- Test: `server/routes/drawings.test.ts`

**BOUNDARY — you MUST NOT modify any files outside this list.** In particular, do NOT touch `server/db.ts`, `server/validate.ts`, `shared/types.ts`, `server/index.ts`, or any other task's files. They are inputs you import, not files you edit.

## Positive Constraints (DO)
- Match the frozen signature verbatim: `export function handleApi(db: Database, req: Request): Promise<Response | null>;`
- Import `Database` from `'bun:sqlite'` (type-only is fine: `import type { Database } from 'bun:sqlite'`).
- Import db functions from `'../db'` and `validateDocument` + `ValidationError` from `'../validate'` (relative imports within `server/`).
- Return `null` (not a `Response`) when `url.pathname` does not start with `/api/`, so the caller (T12) falls through to static serving.
- Always send JSON bodies with header `content-type: application/json` for every non-empty response; error bodies are `{ "error": string }`.
- `DELETE` success returns `204` with an **empty** body (no `content-type`, no JSON).
- Map status codes exactly per the endpoint contract: `GET /api/drawings` → 200 `DrawingMeta[]`; `POST /api/drawings` → 201 `{ id, updatedAt }`; `GET /api/drawings/:id` → 200 `StoredDrawing` or 404; `PUT /api/drawings/:id` → 200 `{ id, updatedAt }` or 404; `DELETE /api/drawings/:id` → 204 or 404.
- Wrap body parsing + validation so that a `ValidationError` → `400 { error }` and a JSON parse failure → `400 { error }`.
- Unknown `/api/...` path → `404 { error }`; known path with an unsupported method → `405 { error }`.

## Negative Constraints (DO NOT)
- DO NOT write SQL literals here — all persistence goes through `../db` functions (architecture.md: "`routes/drawings.ts` … No SQL literals").
- DO NOT add auth, CORS, or static handling here — those are T07/T10/T12.
- DO NOT mint IDs or timestamps here — `insertDrawing`/`updateDrawing` own `crypto.randomUUID()` / `Date.now()`.
- DO NOT use Vitest. Server code importing `bun:sqlite` is tested with `bun test`.
- DO NOT use `~` path aliases (client-only). Use relative imports and `../../shared/types`.
- DO NOT catch-all errors into 500 here; an unexpected throw propagates to T12's `error` hook. Only `ValidationError` and JSON parse errors are caught → 400.

## Implementation Steps

- [ ] **Step 1: Write the failing test file `server/routes/drawings.test.ts`.**

```typescript
import { describe, it, expect } from 'bun:test';
import { Database } from 'bun:sqlite';
import { openDb } from '../db';
import { handleApi } from './drawings';
import type { Document } from '../../shared/types';

/** Minimal valid Document factory for server tests (no client `~` imports). */
function makeDoc(title = 'Test', cols = 4, rows = 4): Document {
  return {
    version: 1,
    title,
    cols,
    rows,
    palette: [
      { name: 'Red', rgb: '#ff0000' },
      { name: 'Blue', rgb: '#0000ff' },
    ],
    cells: { '0,0': 0, '1,1': 1 },
  };
}

function req(method: string, path: string, body?: unknown): Request {
  return new Request(`http://x${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function freshDb(): Database {
  // openDb seeds 6 drawings on empty; that is fine — tests assert relative behavior.
  return openDb(':memory:');
}

describe('handleApi', () => {
  it('should return null when the path is not an /api route', async () => {
    const db = freshDb();
    const res = await handleApi(db, req('GET', '/index.html'));
    expect(res).toBeNull();
  });

  it('should return 200 with a DrawingMeta array when listing drawings', async () => {
    const db = freshDb();
    const res = await handleApi(db, req('GET', '/api/drawings'));
    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    expect(res!.headers.get('content-type')).toContain('application/json');
    const body = await res!.json();
    expect(Array.isArray(body)).toBe(true);
    expect(body.length).toBeGreaterThan(0);
    expect(body[0]).toHaveProperty('id');
    expect(body[0]).toHaveProperty('title');
    expect(body[0]).toHaveProperty('updatedAt');
    expect(body[0]).toHaveProperty('cols');
    expect(body[0]).toHaveProperty('rows');
  });

  it('should create with 201 and round-trip via GET when POSTing a valid Document', async () => {
    const db = freshDb();
    const postRes = await handleApi(db, req('POST', '/api/drawings', makeDoc('Created')));
    expect(postRes!.status).toBe(201);
    const created = await postRes!.json();
    expect(typeof created.id).toBe('string');
    expect(typeof created.updatedAt).toBe('number');

    const getRes = await handleApi(db, req('GET', `/api/drawings/${created.id}`));
    expect(getRes!.status).toBe(200);
    const stored = await getRes!.json();
    expect(stored.id).toBe(created.id);
    expect(stored.updatedAt).toBe(created.updatedAt);
    expect(stored.doc.title).toBe('Created');
  });

  it('should return 400 with an error body when POSTing an invalid Document', async () => {
    const db = freshDb();
    const res = await handleApi(db, req('POST', '/api/drawings', { version: 99, nope: true }));
    expect(res!.status).toBe(400);
    const body = await res!.json();
    expect(typeof body.error).toBe('string');
  });

  it('should return 400 when the POST body is not valid JSON', async () => {
    const db = freshDb();
    const bad = new Request('http://x/api/drawings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json',
    });
    const res = await handleApi(db, bad);
    expect(res!.status).toBe(400);
    const body = await res!.json();
    expect(typeof body.error).toBe('string');
  });

  it('should return 404 when GETting an unknown id', async () => {
    const db = freshDb();
    const res = await handleApi(db, req('GET', '/api/drawings/does-not-exist'));
    expect(res!.status).toBe(404);
    const body = await res!.json();
    expect(typeof body.error).toBe('string');
  });

  it('should return 404 when PUTting an unknown id', async () => {
    const db = freshDb();
    const res = await handleApi(db, req('PUT', '/api/drawings/does-not-exist', makeDoc()));
    expect(res!.status).toBe(404);
  });

  it('should return 200 with new updatedAt when PUTting an existing id', async () => {
    const db = freshDb();
    const created = await (await handleApi(db, req('POST', '/api/drawings', makeDoc('Orig'))))!.json();
    const putRes = await handleApi(db, req('PUT', `/api/drawings/${created.id}`, makeDoc('Renamed')));
    expect(putRes!.status).toBe(200);
    const updated = await putRes!.json();
    expect(updated.id).toBe(created.id);
    expect(typeof updated.updatedAt).toBe('number');

    const stored = await (await handleApi(db, req('GET', `/api/drawings/${created.id}`)))!.json();
    expect(stored.doc.title).toBe('Renamed');
  });

  it('should return 400 when PUTting an invalid Document to an existing id', async () => {
    const db = freshDb();
    const created = await (await handleApi(db, req('POST', '/api/drawings', makeDoc())))!.json();
    const res = await handleApi(db, req('PUT', `/api/drawings/${created.id}`, { bogus: true }));
    expect(res!.status).toBe(400);
  });

  it('should return 204 then 404 when DELETing an existing id', async () => {
    const db = freshDb();
    const created = await (await handleApi(db, req('POST', '/api/drawings', makeDoc())))!.json();
    const delRes = await handleApi(db, req('DELETE', `/api/drawings/${created.id}`));
    expect(delRes!.status).toBe(204);
    expect(await delRes!.text()).toBe('');

    const delAgain = await handleApi(db, req('DELETE', `/api/drawings/${created.id}`));
    expect(delAgain!.status).toBe(404);
  });

  it('should return 405 when using an unsupported method on /api/drawings', async () => {
    const db = freshDb();
    const res = await handleApi(db, req('PATCH', '/api/drawings'));
    expect(res!.status).toBe(405);
  });

  it('should return 404 for an unknown /api path', async () => {
    const db = freshDb();
    const res = await handleApi(db, req('GET', '/api/nope'));
    expect(res!.status).toBe(404);
  });
});
```

- [ ] **Step 2: Run the test and confirm it FAILS (module not yet created).**

  Command:
```
bun test server/routes/drawings.test.ts
```

  Expected: failure. Because `server/routes/drawings.ts` does not exist yet, Bun reports a resolution/build error such as `error: Cannot find module './drawings' from '.../server/routes/drawings.test.ts'` and the run exits non-zero (no passing tests).

- [ ] **Step 3: Create `server/routes/drawings.ts` with the full implementation.**

```typescript
import type { Database } from 'bun:sqlite';
import {
  listDrawingsMeta,
  getDrawingRow,
  insertDrawing,
  updateDrawing,
  deleteDrawingRow,
} from '../db';
import { validateDocument, ValidationError } from '../validate';
import type { Document } from '../../shared/types';

const JSON_HEADERS = { 'content-type': 'application/json' } as const;

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function error(message: string, status: number): Response {
  return json({ error: message }, status);
}

/** Parse the request body as JSON and validate it as a Document, or throw ValidationError. */
async function readDocument(req: Request): Promise<Document> {
  let parsed: unknown;
  try {
    parsed = await req.json();
  } catch {
    throw new ValidationError('Request body is not valid JSON');
  }
  return validateDocument(parsed);
}

/**
 * Handles /api/drawings and /api/drawings/:id (GET/POST/PUT/DELETE).
 * Returns a Response, or null when the request path is not an /api route
 * (so the caller falls through to static serving).
 */
export async function handleApi(db: Database, req: Request): Promise<Response | null> {
  const url = new URL(req.url);
  if (!url.pathname.startsWith('/api/')) return null;

  if (url.pathname === '/api/drawings') {
    switch (req.method) {
      case 'GET':
        return json(listDrawingsMeta(db), 200);
      case 'POST': {
        let doc: Document;
        try {
          doc = await readDocument(req);
        } catch (e) {
          if (e instanceof ValidationError) return error(e.message, 400);
          throw e;
        }
        return json(insertDrawing(db, doc), 201);
      }
      default:
        return error(`Method ${req.method} not allowed`, 405);
    }
  }

  const match = url.pathname.match(/^\/api\/drawings\/([^/]+)$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    switch (req.method) {
      case 'GET': {
        const row = getDrawingRow(db, id);
        return row ? json(row, 200) : error('Drawing not found', 404);
      }
      case 'PUT': {
        let doc: Document;
        try {
          doc = await readDocument(req);
        } catch (e) {
          if (e instanceof ValidationError) return error(e.message, 400);
          throw e;
        }
        const updated = updateDrawing(db, id, doc);
        return updated ? json(updated, 200) : error('Drawing not found', 404);
      }
      case 'DELETE': {
        const deleted = deleteDrawingRow(db, id);
        return deleted ? new Response(null, { status: 204 }) : error('Drawing not found', 404);
      }
      default:
        return error(`Method ${req.method} not allowed`, 405);
    }
  }

  return error('Not found', 404);
}
```

- [ ] **Step 4: Run the test and confirm it PASSES.**

  Command:
```
bun test server/routes/drawings.test.ts
```

  Expected: bun:test summary with all tests passing (e.g. `12 pass`, `0 fail`), exit 0.

  Also type-check the server project per ../knowledge/typecheck.md:
```
bunx tsc -p tsconfig.server.json --noEmit
```

  Expected: no output, exit 0.

- [ ] **Step 5: Commit ONLY this task's files.**

```
git add server/routes/drawings.ts server/routes/drawings.test.ts
git commit -m "feat(server): add drawings API router (handleApi CRUD over /api/drawings)

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

  Do NOT use `git add -A` / `git add .` (there is unrelated in-flight work in the tree — KB `INDEX.md` files, `CLAUDE.md` edits). Stay on branch `feat/bun-server`, never commit to `master`.

## Acceptance Criteria
- [ ] `server/routes/drawings.ts` exports `handleApi(db: Database, req: Request): Promise<Response | null>` matching shared/interfaces.md exactly.
- [ ] Imports: `Database` from `'bun:sqlite'`; db functions from `'../db'`; `validateDocument` + `ValidationError` from `'../validate'`; `Document` type from `'../../shared/types'`. No SQL literals; no `~` aliases; no auth/static logic.
- [ ] `handleApi` returns `null` (not a Response) for any path not starting with `/api/`.
- [ ] Endpoint contract holds: `GET /api/drawings` → 200 `DrawingMeta[]`; `POST /api/drawings` → 201 `{id,updatedAt}` (400 on invalid/non-JSON body); `GET /api/drawings/:id` → 200 `StoredDrawing` else 404; `PUT /api/drawings/:id` → 200 `{id,updatedAt}` (400 invalid, 404 absent); `DELETE /api/drawings/:id` → 204 empty body else 404.
- [ ] Unknown `/api/...` path → 404; unsupported method on a known path → 405. All non-empty responses carry `content-type: application/json` and error bodies are `{ error: string }`; the 204 body is empty.
- [ ] `ValidationError` and JSON-parse failures are caught → 400; no other errors are swallowed (unexpected throws propagate to the composition root's error hook).
- [ ] `bun test server/routes/drawings.test.ts` passes (exit 0); `bunx tsc -p tsconfig.server.json --noEmit` is clean (exit 0).
- [ ] No files outside Scope modified; staged by explicit path; co-author trailer present; on `feat/bun-server`.
