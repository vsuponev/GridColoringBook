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
    const body = (await res!.json()) as Record<string, unknown>[];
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
    const created = (await postRes!.json()) as { id: string; updatedAt: number };
    expect(typeof created.id).toBe('string');
    expect(typeof created.updatedAt).toBe('number');

    const getRes = await handleApi(db, req('GET', `/api/drawings/${created.id}`));
    expect(getRes!.status).toBe(200);
    const stored = (await getRes!.json()) as { id: string; updatedAt: number; doc: Document };
    expect(stored.id).toBe(created.id);
    expect(stored.updatedAt).toBe(created.updatedAt);
    expect(stored.doc.title).toBe('Created');
  });

  it('should return 400 with an error body when POSTing an invalid Document', async () => {
    const db = freshDb();
    const res = await handleApi(db, req('POST', '/api/drawings', { version: 99, nope: true }));
    expect(res!.status).toBe(400);
    const body = (await res!.json()) as { error: string };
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
    const body = (await res!.json()) as { error: string };
    expect(typeof body.error).toBe('string');
  });

  it('should return 404 when GETting an unknown id', async () => {
    const db = freshDb();
    const res = await handleApi(db, req('GET', '/api/drawings/does-not-exist'));
    expect(res!.status).toBe(404);
    const body = (await res!.json()) as { error: string };
    expect(typeof body.error).toBe('string');
  });

  it('should return 404 when PUTting an unknown id', async () => {
    const db = freshDb();
    const res = await handleApi(db, req('PUT', '/api/drawings/does-not-exist', makeDoc()));
    expect(res!.status).toBe(404);
  });

  it('should return 200 with new updatedAt when PUTting an existing id', async () => {
    const db = freshDb();
    const created = (await (await handleApi(db, req('POST', '/api/drawings', makeDoc('Orig'))))!.json()) as { id: string; updatedAt: number };
    const putRes = await handleApi(db, req('PUT', `/api/drawings/${created.id}`, makeDoc('Renamed')));
    expect(putRes!.status).toBe(200);
    const updated = (await putRes!.json()) as { id: string; updatedAt: number };
    expect(updated.id).toBe(created.id);
    expect(typeof updated.updatedAt).toBe('number');

    const stored = (await (await handleApi(db, req('GET', `/api/drawings/${created.id}`)))!.json()) as { doc: Document };
    expect(stored.doc.title).toBe('Renamed');
  });

  it('should return 400 when PUTting an invalid Document to an existing id', async () => {
    const db = freshDb();
    const created = (await (await handleApi(db, req('POST', '/api/drawings', makeDoc())))!.json()) as { id: string };
    const res = await handleApi(db, req('PUT', `/api/drawings/${created.id}`, { bogus: true }));
    expect(res!.status).toBe(400);
  });

  it('should return 204 then 404 when DELETing an existing id', async () => {
    const db = freshDb();
    const created = (await (await handleApi(db, req('POST', '/api/drawings', makeDoc())))!.json()) as { id: string };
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
