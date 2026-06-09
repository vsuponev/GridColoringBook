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
