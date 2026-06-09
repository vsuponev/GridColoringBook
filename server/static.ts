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
