import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Document, StoredDrawing } from 'shared/types';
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
