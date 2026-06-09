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
