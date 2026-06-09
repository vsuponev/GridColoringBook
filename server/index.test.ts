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
    const body = (await res.json()) as { error: unknown };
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
