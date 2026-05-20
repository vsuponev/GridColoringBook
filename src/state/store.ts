/**
 * In-memory store standing in for the server API. Lets the UI run as a
 * fully working SPA without a backend. The real API client (api/client.ts)
 * shares the same shape so swapping it in later is a single import change.
 */
import { useEffect, useState } from 'react';
import type { Document } from 'shared/types';
import { MOCK_DRAWINGS, type StoredDrawing } from '~/data/mockDrawings';

const KEY = 'gcb:state:v1';

type StateShape = { drawings: StoredDrawing[] };

function load(): StateShape {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StateShape;
      if (parsed.drawings) return parsed;
    }
  } catch {}
  return { drawings: MOCK_DRAWINGS };
}

let state: StateShape = load();
const listeners = new Set<() => void>();

function emit() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
  for (const l of listeners) l();
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function listDrawings(): StoredDrawing[] {
  return [...state.drawings].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getDrawing(id: string): StoredDrawing | undefined {
  return state.drawings.find(d => d.id === id);
}

export function saveDrawing(id: string, doc: Document): void {
  const i = state.drawings.findIndex(d => d.id === id);
  const updatedAt = Date.now();
  if (i >= 0) {
    const next = [...state.drawings];
    next[i] = { ...next[i], doc, updatedAt };
    state = { drawings: next };
  } else {
    state = { drawings: [...state.drawings, { id, doc, updatedAt }] };
  }
  emit();
}

export function deleteDrawing(id: string): void {
  state = { drawings: state.drawings.filter(d => d.id !== id) };
  emit();
}

export function createDrawing(doc: Document): string {
  const id = `d_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  state = { drawings: [...state.drawings, { id, doc, updatedAt: Date.now() }] };
  emit();
  return id;
}

export function duplicateDrawing(id: string): string | null {
  const src = getDrawing(id);
  if (!src) return null;
  const doc: Document = {
    ...src.doc,
    title: `${src.doc.title} (copy)`,
    palette: src.doc.palette.map(c => ({ ...c })),
    cells: { ...src.doc.cells },
  };
  return createDrawing(doc);
}

export function renameDrawing(id: string, title: string): void {
  const i = state.drawings.findIndex(d => d.id === id);
  if (i < 0) return;
  const next = [...state.drawings];
  next[i] = {
    ...next[i],
    doc: { ...next[i].doc, title },
    updatedAt: Date.now(),
  };
  state = { drawings: next };
  emit();
}

// React hook
export function useStore<T>(selector: (s: StateShape) => T): T {
  const [, setTick] = useState(0);
  useEffect(() => subscribe(() => setTick(x => x + 1)), []);
  return selector(state);
}
