# Task T09: Reactive store

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md (always), ../knowledge/run-frontend-tests.md (client code), ../knowledge/commit.md (always)

## Dependencies
- Depends on: T02 (adds `StoredDrawing` to `shared/types.ts`), T08 (creates `src/api/client.ts`)
- Depended on by: T13 (Gallery/GalleryCard), T14 (Editor), T15 (Print), T16 (deletes the old `store.ts`)

## Scope
**Files:**
- Create: `src/state/drawingsStore.ts`
- Test: `src/state/drawingsStore.test.ts`

**BOUNDARY — you MUST NOT modify any files outside this list.**
- Do NOT touch `src/state/store.ts` (still imported by routes until T16 — leave it).
- Do NOT touch `src/api/client.ts` (owned by T08).
- Do NOT touch `shared/types.ts` (owned by T02).
- Do NOT touch any route/component file.

## Positive Constraints (DO)
- Import the client CRUD functions namespaced: `import * as client from '~/api/client'`.
- Import types only via `import type { Document, DrawingMeta, StoredDrawing } from 'shared/types'`
  (`verbatimModuleSyntax` is on — type-only imports must use `import type`).
- Match the FROZEN signatures in `../shared/interfaces.md` verbatim (`AsyncStatus`, `useDrawings`,
  `useDrawing`, the four mutations).
- Mirror the `subscribe`-idiom from `src/state/store.ts`: a module-level `Set<() => void>` of listeners,
  `subscribeList(fn)` returning an unsubscribe closure, and `invalidateList()` that notifies every listener.
- Each mutation calls the matching `client.*` function first, then calls `invalidateList()` so `useDrawings`
  refetches.
- `duplicateDrawing` uses `structuredClone(src.doc)` to deep-copy, then sets `title: <orig> + ' (copy)'`.
- Keep the module-level bus (`subscribeList`/`invalidateList`) exported and independent of the React hooks so
  the test can exercise it without React Testing Library.

## Negative Constraints (DO NOT)
- DO NOT import from `~/api/client` inside route/component code in this task (only this store imports it) —
  that rule is enforced in later tasks; here you only own the store + its test.
- DO NOT re-implement HTTP, `fetch`, or auth — delegate entirely to `client.ts`.
- DO NOT test the React hooks (`useDrawings`/`useDrawing`) — no React Testing Library is configured. Only test
  the mutation functions and the invalidation bus.
- DO NOT use `bun test` for this file — Vitest config (aliases, setup) is required. Use `bunx vitest run`.
- DO NOT mutate `src.doc` in place when duplicating (immutability rule for `Document`).
- DO NOT stage any file outside this task's Scope when committing.

## Implementation Steps

- [ ] **Step 1: Write the failing test.**
  Create `src/state/drawingsStore.test.ts` with the full content below. It mocks `~/api/client` with
  `vi.mock`, then exercises the mutation wrappers and the invalidation bus.

  ```typescript
  import { describe, it, expect, vi, beforeEach } from 'vitest';
  import type { Document, DrawingMeta, StoredDrawing } from 'shared/types';
  import { emptyDocument } from '~/model/document';

  // Mock the HTTP client the store wraps. Each export is a vi.fn we configure per-test.
  vi.mock('~/api/client', () => ({
    listDrawings: vi.fn(),
    getDrawing: vi.fn(),
    createDrawing: vi.fn(),
    saveDrawing: vi.fn(),
    deleteDrawing: vi.fn(),
  }));

  import * as client from '~/api/client';
  import {
    subscribeList,
    invalidateList,
    createDrawing,
    saveDrawing,
    deleteDrawing,
    duplicateDrawing,
  } from './drawingsStore';

  const mockClient = client as unknown as {
    listDrawings: ReturnType<typeof vi.fn>;
    getDrawing: ReturnType<typeof vi.fn>;
    createDrawing: ReturnType<typeof vi.fn>;
    saveDrawing: ReturnType<typeof vi.fn>;
    deleteDrawing: ReturnType<typeof vi.fn>;
  };

  function doc(title = 'Fish'): Document {
    return emptyDocument(4, 4, title);
  }

  function stored(id: string, d: Document): StoredDrawing {
    return { id, doc: d, updatedAt: 1000 };
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('invalidation bus', () => {
    it('should notify a subscribed listener when invalidateList is called', () => {
      const fn = vi.fn();
      const unsub = subscribeList(fn);
      invalidateList();
      expect(fn).toHaveBeenCalledTimes(1);
      unsub();
    });

    it('should stop notifying a listener after its unsubscribe is called', () => {
      const fn = vi.fn();
      const unsub = subscribeList(fn);
      unsub();
      invalidateList();
      expect(fn).not.toHaveBeenCalled();
    });
  });

  describe('createDrawing', () => {
    it('should call client.createDrawing, invalidate the list, and resolve to the new id', async () => {
      mockClient.createDrawing.mockResolvedValue({ id: 'new-id', updatedAt: 2000 });
      const listener = vi.fn();
      const unsub = subscribeList(listener);
      const d = doc('Cat');

      const id = await createDrawing(d);

      expect(id).toBe('new-id');
      expect(mockClient.createDrawing).toHaveBeenCalledWith(d);
      expect(listener).toHaveBeenCalledTimes(1);
      unsub();
    });
  });

  describe('saveDrawing', () => {
    it('should call client.saveDrawing and invalidate the list', async () => {
      mockClient.saveDrawing.mockResolvedValue({ updatedAt: 3000 });
      const listener = vi.fn();
      const unsub = subscribeList(listener);
      const d = doc('Dog');

      await saveDrawing('abc', d);

      expect(mockClient.saveDrawing).toHaveBeenCalledWith('abc', d);
      expect(listener).toHaveBeenCalledTimes(1);
      unsub();
    });
  });

  describe('deleteDrawing', () => {
    it('should call client.deleteDrawing and invalidate the list', async () => {
      mockClient.deleteDrawing.mockResolvedValue(undefined);
      const listener = vi.fn();
      const unsub = subscribeList(listener);

      await deleteDrawing('gone');

      expect(mockClient.deleteDrawing).toHaveBeenCalledWith('gone');
      expect(listener).toHaveBeenCalledTimes(1);
      unsub();
    });
  });

  describe('duplicateDrawing', () => {
    it('should return null and not create when the source is missing', async () => {
      mockClient.getDrawing.mockResolvedValue(null);

      const result = await duplicateDrawing('missing');

      expect(result).toBeNull();
      expect(mockClient.createDrawing).not.toHaveBeenCalled();
    });

    it('should copy the source doc with a " (copy)" title and return the new id', async () => {
      const src = stored('src-id', doc('Original'));
      mockClient.getDrawing.mockResolvedValue(src);
      mockClient.createDrawing.mockResolvedValue({ id: 'dup-id', updatedAt: 4000 });
      const listener = vi.fn();
      const unsub = subscribeList(listener);

      const result = await duplicateDrawing('src-id');

      expect(result).toBe('dup-id');
      expect(mockClient.createDrawing).toHaveBeenCalledTimes(1);
      const copyArg = mockClient.createDrawing.mock.calls[0][0] as Document;
      expect(copyArg.title).toBe('Original (copy)');
      // deep copy: mutating the copy must not affect the source doc
      expect(copyArg).not.toBe(src.doc);
      expect(listener).toHaveBeenCalledTimes(1);
      unsub();
    });
  });
  ```

- [ ] **Step 2: Run the test and expect FAIL.**
  Command:
  ```
  bunx vitest run src/state/drawingsStore.test.ts
  ```
  Expected: the run FAILS because `src/state/drawingsStore.ts` does not yet exist — Vitest reports a
  resolution / "Failed to load url ./drawingsStore" (or "Cannot find module") error for the import. Exit code
  non-zero.

- [ ] **Step 3: Implement the store (minimal, full code).**
  Create `src/state/drawingsStore.ts` with exactly this content:

  ```typescript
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
  ```

- [ ] **Step 4: Run the test and expect PASS.**
  Command:
  ```
  bunx vitest run src/state/drawingsStore.test.ts
  ```
  Expected: Vitest summary with all 7 tests passing (2 bus + 1 create + 1 save + 1 delete + 2 duplicate),
  exit 0.

  Then type-check (client/shared config):
  ```
  bunx tsc --noEmit
  ```
  Expected: no output, exit 0.

- [ ] **Step 5: Commit (stage ONLY this task's files).**
  ```
  git add src/state/drawingsStore.ts src/state/drawingsStore.test.ts
  git commit -m "feat(client): reactive drawings store over the HTTP client

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```
  (Work happens on `feat/bun-server`; never commit to `master`. Never `git add -A`.)

## Acceptance Criteria
- [ ] `src/state/drawingsStore.ts` exports `AsyncStatus`, `useDrawings`, `useDrawing`, `createDrawing`,
      `saveDrawing`, `deleteDrawing`, `duplicateDrawing` with signatures matching `../shared/interfaces.md`
      exactly.
- [ ] The module also exports the testable bus `subscribeList(fn) => () => void` and `invalidateList(): void`.
- [ ] Mutations delegate to `~/api/client` and call `invalidateList()` after a successful client call.
- [ ] `duplicateDrawing` returns `null` when the source is `null`, otherwise deep-copies via
      `structuredClone`, appends ` (copy)` to the title, creates the copy, and returns the new id.
- [ ] `bunx vitest run src/state/drawingsStore.test.ts` passes (all 7 tests, exit 0).
- [ ] `bunx tsc --noEmit` passes with no output (exit 0).
- [ ] React hooks are NOT exercised by the test (no RTL configured); only mutations + bus are tested.
- [ ] No files outside Scope modified (`store.ts`, `client.ts`, `shared/types.ts`, routes untouched).
- [ ] Single commit on `feat/bun-server` staging only the two Scope files; co-author trailer present.
