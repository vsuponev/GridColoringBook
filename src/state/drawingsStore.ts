/**
 * Reactive layer over the HTTP client. Hand-rolled (no external state library):
 * React hooks for reads, plain async functions for mutations, and a module-level
 * list-invalidation bus so the Gallery refetches after any write. Replaces store.ts.
 *
 * RULE: routes/components import ONLY from this module (not ~/api/client) — except
 * GalleryCard, which may import getDrawing from ~/api/client for thumbnail fetches.
 */
import { useEffect, useState } from 'react';
import type { Document, DrawingMeta, StoredDrawing } from 'shared/types';
import * as client from '~/api/client';

export type AsyncStatus = 'loading' | 'success' | 'error';

// --- list-invalidation bus (mirrors store.ts's subscribe idiom) -----------
const listListeners = new Set<() => void>();

/** Subscribe to list invalidations. Returns an unsubscribe closure. */
export function subscribeList(fn: () => void): () => void {
  listListeners.add(fn);
  return () => {
    listListeners.delete(fn);
  };
}

/** Notify every list listener (called after a mutation). */
export function invalidateList(): void {
  for (const fn of listListeners) fn();
}

// --- hooks ----------------------------------------------------------------
export function useDrawings(): {
  data: DrawingMeta[];
  status: AsyncStatus;
  error: Error | null;
  refetch: () => void;
} {
  const [data, setData] = useState<DrawingMeta[]>([]);
  const [status, setStatus] = useState<AsyncStatus>('loading');
  const [error, setError] = useState<Error | null>(null);
  // bump to force a refetch; also incremented by list invalidations.
  const [tick, setTick] = useState(0);

  const refetch = () => setTick(t => t + 1);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setError(null);
    client
      .listDrawings()
      .then(list => {
        if (cancelled) return;
        setData(list);
        setStatus('success');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err : new Error(String(err)));
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [tick]);

  useEffect(() => subscribeList(refetch), []);

  return { data, status, error, refetch };
}

export function useDrawing(id: string): {
  data: StoredDrawing | null;
  status: AsyncStatus;
  error: Error | null;
} {
  const [data, setData] = useState<StoredDrawing | null>(null);
  const [status, setStatus] = useState<AsyncStatus>('loading');
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setError(null);
    setData(null);
    client
      .getDrawing(id)
      .then(row => {
        if (cancelled) return;
        setData(row);
        setStatus('success');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err : new Error(String(err)));
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return { data, status, error };
}

// --- mutations (wrap client, then invalidate the list) --------------------
export async function createDrawing(doc: Document): Promise<string> {
  const { id } = await client.createDrawing(doc);
  invalidateList();
  return id;
}

export async function saveDrawing(id: string, doc: Document): Promise<void> {
  await client.saveDrawing(id, doc);
  invalidateList();
}

export async function deleteDrawing(id: string): Promise<void> {
  await client.deleteDrawing(id);
  invalidateList();
}

export async function duplicateDrawing(id: string): Promise<string | null> {
  const src = await client.getDrawing(id);
  if (!src) return null;
  const copy: Document = structuredClone(src.doc);
  copy.title = `${src.doc.title} (copy)`;
  const { id: newId } = await client.createDrawing(copy);
  invalidateList();
  return newId;
}
