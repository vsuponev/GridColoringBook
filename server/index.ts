import { Database } from 'bun:sqlite';
import { loadConfig } from './config';
import type { AppConfig } from './config';
import { openDb } from './db';
import { checkAuth } from './auth';
import { serveStatic } from './static';
import { handleApi } from './routes/drawings';
import { ValidationError } from './validate';

/** JSON error response with the canonical `{ error }` body. */
function errorResponse(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function isApiRequest(req: Request): boolean {
  const { pathname } = new URL(req.url);
  return pathname === '/api' || pathname.startsWith('/api/');
}

/**
 * Pure, testable request handler. Order: auth guard (api routes only) → api router → static/SPA fallback,
 * wrapped in a top-level try/catch that maps ValidationError → 400 and anything else → 500.
 */
export function createFetchHandler(
  db: Database,
  config: AppConfig,
): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    try {
      if (isApiRequest(req)) {
        const unauthorized = checkAuth(req, config);
        if (unauthorized) return unauthorized;
      }
      const apiRes = await handleApi(db, req);
      if (apiRes) return apiRes;
      return await serveStatic(req, config);
    } catch (err) {
      if (err instanceof ValidationError) {
        return errorResponse(err.message, 400);
      }
      return errorResponse('internal', 500);
    }
  };
}

if (import.meta.main) {
  const config = loadConfig();
  const db = openDb(config.dbPath);
  const server = Bun.serve({
    port: config.port,
    hostname: '0.0.0.0',
    fetch: createFetchHandler(db, config),
    error() {
      return errorResponse('internal', 500);
    },
  });
  console.log(`Grid Coloring Book server listening on http://${server.hostname}:${server.port}`);
}
