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
