# Task T08: HTTP client

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md, ../knowledge/run-frontend-tests.md, ../knowledge/commit.md

## Dependencies
- Depends on: T02 (adds `StoredDrawing` to `shared/types.ts`; this module imports it)
- Depended on by: T09 (`src/state/drawingsStore.ts` wraps this client), T13 (`GalleryCard` imports `getDrawing` from here)

## Scope
**Files:**
- Create: `src/api/client.ts`
- Test: `src/api/client.test.ts`

**BOUNDARY — you MUST NOT modify any files outside this list.**
You depend on `StoredDrawing` already existing in `shared/types.ts` (produced by T02). Do NOT add it
yourself; if it is missing, T02 has not landed and this task is blocked.

## Positive Constraints (DO)
- Match the FROZEN INTERFACE for `src/api/client.ts` in `../shared/interfaces.md` verbatim (names, params, return types).
- Use `fetch` with **relative** `/api/...` URLs only (same-origin in prod, Vite-proxied in dev — no absolute origins, no CORS).
- Funnel every request through one private helper `request(method, path, body?)` that:
  - sets `Content-Type: application/json` **only when there is a body**;
  - sets `Authorization: Bearer <token>` when `getAuthToken()` returns a non-null token;
  - on `res.status === 401`: `clearAuthToken()`, then (guarded by `typeof window !== 'undefined'`)
    `window.dispatchEvent(new Event('gcb:unauthorized'))`, then `throw new ApiError('unauthorized', 401)`;
  - on any other non-`res.ok`: `throw new ApiError(text || res.statusText, res.status)` where `text` is the response body text.
- `getDrawing(id)` returns `null` when `res.status === 404` (must NOT throw); otherwise parses JSON to `StoredDrawing`.
- `deleteDrawing(id)` issues `DELETE` and resolves `void` on success (server returns `204`, no body to parse).
- Token helpers use `localStorage` key `'gcb:token'`, each guarded by `typeof localStorage !== 'undefined'`
  so importing the module under the Vitest `node` environment never throws.
- Use `import type { … } from 'shared/types'` (type-only import; `verbatimModuleSyntax` is on).
- Test names follow `should <expected> when <condition>`; use `describe`/`it`/`expect` from `vitest`.

## Negative Constraints (DO NOT)
- DO NOT import React, the store, or any `~/state/*` module — `client.ts` is the only HTTP-aware module and has no UI deps.
- DO NOT read `Bun.env` or any env; the client has no config. URLs are hard-relative.
- DO NOT use absolute URLs, hostnames, or ports anywhere.
- DO NOT throw on `404` from `getDrawing` (it returns `null`).
- DO NOT touch `localStorage`/`window` at module top-level or unguarded — only inside functions, behind the `typeof` guards.
- DO NOT use `bun test` for the test (Vitest config provides the `shared` alias + setup). Use `bunx vitest run`.
- DO NOT modify `shared/types.ts`, `store.ts`, or any file outside Scope.

## Implementation Steps

- [ ] **Step 1: Write the failing test `src/api/client.test.ts`.**
  Full file:
  ```typescript
  import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
  import type { Document } from 'shared/types';
  import {
    ApiError,
    listDrawings,
    getDrawing,
    createDrawing,
    saveDrawing,
    deleteDrawing,
    getAuthToken,
    setAuthToken,
    clearAuthToken,
  } from './client';

  // --- Test doubles for the browser globals (Vitest env is 'node') ---------

  /** Map-backed localStorage stub matching the Storage surface client.ts uses. */
  function makeLocalStorage(): Storage {
    const m = new Map<string, string>();
    return {
      get length() { return m.size; },
      clear: () => m.clear(),
      getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
      key: (i: number) => Array.from(m.keys())[i] ?? null,
      removeItem: (k: string) => { m.delete(k); },
      setItem: (k: string, v: string) => { m.set(k, String(v)); },
    } as Storage;
  }

  /** Build a Response-like object good enough for client.ts (ok/status/json/text). */
  function res(
    status: number,
    body: unknown,
    { isText = false }: { isText?: boolean } = {},
  ): Response {
    return {
      ok: status >= 200 && status < 300,
      status,
      statusText: `status ${status}`,
      json: async () => body,
      text: async () => (isText ? String(body) : JSON.stringify(body)),
    } as unknown as Response;
  }

  const sampleDoc: Document = {
    version: 1,
    title: 'Sample',
    cols: 2,
    rows: 2,
    palette: [{ name: 'Black', rgb: '#000000' }],
    cells: { '0,0': 0 },
  };

  let fetchMock: ReturnType<typeof vi.fn>;
  let dispatched: string[];

  beforeEach(() => {
    // localStorage stub
    (globalThis as unknown as { localStorage: Storage }).localStorage = makeLocalStorage();
    // window stub that records dispatched event types
    dispatched = [];
    (globalThis as unknown as { window: { dispatchEvent: (e: Event) => boolean } }).window = {
      dispatchEvent: (e: Event) => { dispatched.push(e.type); return true; },
    };
    // fetch stub
    fetchMock = vi.fn();
    (globalThis as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
    delete (globalThis as unknown as { localStorage?: unknown }).localStorage;
    vi.restoreAllMocks();
  });

  describe('auth token helpers', () => {
    it('should round-trip the token through localStorage when set then read', () => {
      expect(getAuthToken()).toBeNull();
      setAuthToken('secret');
      expect(getAuthToken()).toBe('secret');
      clearAuthToken();
      expect(getAuthToken()).toBeNull();
    });
  });

  describe('listDrawings', () => {
    it('should return the parsed meta array when the server responds 200', async () => {
      const metas = [
        { id: 'a', title: 'A', updatedAt: 2, cols: 2, rows: 2 },
        { id: 'b', title: 'B', updatedAt: 1, cols: 4, rows: 4 },
      ];
      fetchMock.mockResolvedValueOnce(res(200, metas));
      const out = await listDrawings();
      expect(out).toEqual(metas);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('/api/drawings');
      expect(init.method).toBe('GET');
    });

    it('should attach an Authorization header when a token is stored', async () => {
      setAuthToken('tok123');
      fetchMock.mockResolvedValueOnce(res(200, []));
      await listDrawings();
      const init = fetchMock.mock.calls[0][1];
      expect(init.headers.Authorization).toBe('Bearer tok123');
    });
  });

  describe('getDrawing', () => {
    it('should return the StoredDrawing when the server responds 200', async () => {
      const stored = { id: 'a', doc: sampleDoc, updatedAt: 5 };
      fetchMock.mockResolvedValueOnce(res(200, stored));
      const out = await getDrawing('a');
      expect(out).toEqual(stored);
      expect(fetchMock.mock.calls[0][0]).toBe('/api/drawings/a');
    });

    it('should return null when the server responds 404', async () => {
      fetchMock.mockResolvedValueOnce(res(404, { error: 'not found' }));
      const out = await getDrawing('missing');
      expect(out).toBeNull();
    });
  });

  describe('createDrawing', () => {
    it('should POST the document and return id + updatedAt when the server responds 201', async () => {
      fetchMock.mockResolvedValueOnce(res(201, { id: 'new', updatedAt: 99 }));
      const out = await createDrawing(sampleDoc);
      expect(out).toEqual({ id: 'new', updatedAt: 99 });
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('/api/drawings');
      expect(init.method).toBe('POST');
      expect(init.headers['Content-Type']).toBe('application/json');
      expect(JSON.parse(init.body)).toEqual(sampleDoc);
    });
  });

  describe('saveDrawing', () => {
    it('should PUT the document and return updatedAt when the server responds 200', async () => {
      fetchMock.mockResolvedValueOnce(res(200, { id: 'a', updatedAt: 123 }));
      const out = await saveDrawing('a', sampleDoc);
      expect(out).toEqual({ id: 'a', updatedAt: 123 });
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('/api/drawings/a');
      expect(init.method).toBe('PUT');
    });
  });

  describe('deleteDrawing', () => {
    it('should resolve void when the server responds 204', async () => {
      fetchMock.mockResolvedValueOnce(res(204, '', { isText: true }));
      await expect(deleteDrawing('a')).resolves.toBeUndefined();
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('/api/drawings/a');
      expect(init.method).toBe('DELETE');
    });
  });

  describe('error mapping', () => {
    it('should throw ApiError with the status when the server returns 500', async () => {
      fetchMock.mockResolvedValueOnce(res(500, 'boom', { isText: true }));
      await expect(listDrawings()).rejects.toMatchObject({
        name: 'ApiError',
        status: 500,
        message: 'boom',
      });
    });

    it('should throw an ApiError instance carrying the numeric status when the server returns 400', async () => {
      fetchMock.mockResolvedValueOnce(res(400, 'bad', { isText: true }));
      const err = await createDrawing(sampleDoc).catch((e) => e);
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(400);
    });

    it('should clear the token and dispatch gcb:unauthorized when the server returns 401', async () => {
      setAuthToken('stale');
      fetchMock.mockResolvedValueOnce(res(401, 'nope', { isText: true }));
      const err = await listDrawings().catch((e) => e);
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(401);
      expect(getAuthToken()).toBeNull();
      expect(dispatched).toContain('gcb:unauthorized');
    });
  });
  ```

- [ ] **Step 2: Run the test and expect FAIL.**
  Command:
  ```
  bunx vitest run src/api/client.test.ts
  ```
  Expected: the run fails because `./client` cannot be resolved (module does not exist yet) — Vitest reports
  `Failed to load url ./client` / `Cannot find module './client'`, exit code 1.

- [ ] **Step 3: Create `src/api/client.ts` (minimal implementation).**
  Full file:
  ```typescript
  /**
   * The only HTTP-aware module in the browser bundle. Wraps fetch over the
   * relative /api surface; same-origin in prod, Vite-proxied in dev (no CORS).
   * Auth token lives in localStorage; a 401 clears it and dispatches a window
   * event so the app can reopen its auth modal. All non-2xx (except getDrawing's
   * 404) surface as a thrown ApiError carrying the HTTP status.
   */
  import type { Document, DrawingMeta, StoredDrawing } from 'shared/types';

  const TOKEN_KEY = 'gcb:token';
  const API_BASE = '/api/drawings';

  /** Typed transport error: every non-2xx (except getDrawing 404) throws this. */
  export class ApiError extends Error {
    readonly status: number;
    constructor(message: string, status: number) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
    }
  }

  // --- Auth token (localStorage, guarded so import under node is safe) -------

  export function getAuthToken(): string | null {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(TOKEN_KEY);
  }

  export function setAuthToken(token: string): void {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(TOKEN_KEY, token);
  }

  export function clearAuthToken(): void {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(TOKEN_KEY);
  }

  // --- Core request helper ---------------------------------------------------

  type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

  async function request(method: Method, path: string, body?: unknown): Promise<Response> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const token = getAuthToken();
    if (token !== null) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (res.status === 401) {
      clearAuthToken();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('gcb:unauthorized'));
      }
      throw new ApiError('unauthorized', 401);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new ApiError(text || res.statusText, res.status);
    }
    return res;
  }

  // --- CRUD ------------------------------------------------------------------

  export async function listDrawings(): Promise<DrawingMeta[]> {
    const res = await request('GET', API_BASE);
    return (await res.json()) as DrawingMeta[];
  }

  export async function getDrawing(id: string): Promise<StoredDrawing | null> {
    const res = await fetch(`${API_BASE}/${id}`, { headers: authHeaders() });
    if (res.status === 404) return null;
    if (res.status === 401) {
      clearAuthToken();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('gcb:unauthorized'));
      }
      throw new ApiError('unauthorized', 401);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new ApiError(text || res.statusText, res.status);
    }
    return (await res.json()) as StoredDrawing;
  }

  export async function createDrawing(doc: Document): Promise<{ id: string; updatedAt: number }> {
    const res = await request('POST', API_BASE, doc);
    return (await res.json()) as { id: string; updatedAt: number };
  }

  export async function saveDrawing(id: string, doc: Document): Promise<{ updatedAt: number }> {
    const res = await request('PUT', `${API_BASE}/${id}`, doc);
    return (await res.json()) as { updatedAt: number };
  }

  export async function deleteDrawing(id: string): Promise<void> {
    await request('DELETE', `${API_BASE}/${id}`);
  }

  /** Read-only header set shared by getDrawing's bespoke 404-aware path. */
  function authHeaders(): Record<string, string> {
    const token = getAuthToken();
    return token !== null ? { Authorization: `Bearer ${token}` } : {};
  }
  ```

- [ ] **Step 4: Run the test and expect PASS.**
  Command:
  ```
  bunx vitest run src/api/client.test.ts
  ```
  Expected: Vitest summary with all tests in `src/api/client.test.ts` passing (every `it` green), exit 0.

  Then type-check (this task touches client/shared code only):
  ```
  bunx tsc --noEmit
  ```
  Expected: no output, exit 0.

- [ ] **Step 5: Commit ONLY this task's files.**
  ```
  git add src/api/client.ts src/api/client.test.ts
  git commit -m "feat(client): typed async HTTP client over /api

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```
  (On branch `feat/bun-server`; never `git add -A`.)

## Acceptance Criteria
- [ ] `src/api/client.ts` exports `ApiError`, `listDrawings`, `getDrawing`, `createDrawing`, `saveDrawing`,
      `deleteDrawing`, `getAuthToken`, `setAuthToken`, `clearAuthToken` — signatures match `../shared/interfaces.md` exactly.
- [ ] All requests use relative `/api/...` URLs (no absolute origin/host/port anywhere).
- [ ] `getDrawing` returns `null` on `404` and throws `ApiError` on other non-2xx.
- [ ] A `401` on any request clears the stored token and dispatches a `gcb:unauthorized` window event (window-guarded).
- [ ] `Authorization: Bearer <token>` is attached iff a token is stored; `Content-Type: application/json` is set iff a body is sent.
- [ ] `localStorage`/`window` access is guarded by `typeof` so importing the module under the Vitest `node` env never throws.
- [ ] `bunx vitest run src/api/client.test.ts` passes (exit 0).
- [ ] `bunx tsc --noEmit` passes (exit 0).
- [ ] Matches shared/interfaces.md exactly.
- [ ] No files outside Scope modified.
