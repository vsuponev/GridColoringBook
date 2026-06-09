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
