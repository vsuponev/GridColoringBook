import { describe, it, expect } from 'bun:test';
import type { Document } from '../shared/types';
import { SEED_DOCUMENTS } from './seed';
import {
  openDb,
  listDrawingsMeta,
  getDrawingRow,
  insertDrawing,
  updateDrawing,
  deleteDrawingRow,
} from './db';

/**
 * Local Document factory — server tests must not import the client `~/model`
 * alias graph (they run under `bun test`, not Vitest). Builds a minimal but
 * schema-valid Document straight from the shared type.
 */
function makeDoc(overrides: Partial<Document> = {}): Document {
  return {
    version: 1,
    title: 'Test Drawing',
    cols: 8,
    rows: 6,
    palette: [
      { name: 'black', rgb: '#000000' },
      { name: 'red', rgb: '#ff0000' },
    ],
    cells: { '0,0': 0, '1,0': 1, '2,3': 1 },
    ...overrides,
  };
}

describe('openDb / seedIfEmpty', () => {
  it('should seed exactly 6 drawings when the database is empty', () => {
    expect(SEED_DOCUMENTS.length).toBe(6);
    const db = openDb(':memory:');
    try {
      expect(listDrawingsMeta(db).length).toBe(6);
    } finally {
      db.close();
    }
  });

  it('should not re-seed a database that already has rows', () => {
    const db = openDb(':memory:');
    try {
      deleteAll(db);
      insertDrawing(db, makeDoc({ title: 'Only One' }));
      // Re-running seedIfEmpty via a fresh openDb-equivalent path would seed
      // only an empty table; here the table is non-empty so count stays 1.
      const seedIfEmpty = (require('./db') as typeof import('./db')).seedIfEmpty;
      seedIfEmpty(db);
      expect(listDrawingsMeta(db).length).toBe(1);
    } finally {
      db.close();
    }
  });
});

describe('insertDrawing / getDrawingRow', () => {
  it('should round-trip the full document when inserting then fetching by id', () => {
    const db = openDb(':memory:');
    try {
      deleteAll(db);
      const doc = makeDoc({ title: 'Round Trip', cols: 10, rows: 7 });
      const { id, updatedAt } = insertDrawing(db, doc);
      expect(typeof id).toBe('string');
      expect(id.length).toBeGreaterThan(0);
      expect(typeof updatedAt).toBe('number');

      const row = getDrawingRow(db, id);
      expect(row).not.toBeNull();
      expect(row!.id).toBe(id);
      expect(row!.updatedAt).toBe(updatedAt);
      expect(row!.doc).toEqual(doc);
    } finally {
      db.close();
    }
  });

  it('should return null from getDrawingRow for an unknown id', () => {
    const db = openDb(':memory:');
    try {
      expect(getDrawingRow(db, 'does-not-exist')).toBeNull();
    } finally {
      db.close();
    }
  });
});

describe('listDrawingsMeta', () => {
  it('should return metadata sorted by updatedAt descending and exclude the payload', () => {
    const db = openDb(':memory:');
    try {
      deleteAll(db);
      const older = insertDrawing(db, makeDoc({ title: 'Older' }));
      const newer = insertDrawing(db, makeDoc({ title: 'Newer' }));
      // Force a strict ordering regardless of clock granularity.
      db.query('UPDATE drawings SET updated_at = ? WHERE id = ?').run(1000, older.id);
      db.query('UPDATE drawings SET updated_at = ? WHERE id = ?').run(2000, newer.id);

      const metas = listDrawingsMeta(db);
      expect(metas.length).toBe(2);
      expect(metas[0].id).toBe(newer.id);
      expect(metas[1].id).toBe(older.id);
      expect(metas[0].updatedAt).toBe(2000);
      // Meta shape only — no `doc`/`payload` leak.
      expect(Object.keys(metas[0]).sort()).toEqual(
        ['cols', 'id', 'rows', 'title', 'updatedAt'],
      );
    } finally {
      db.close();
    }
  });
});

describe('updateDrawing', () => {
  it('should replace the payload and bump updatedAt for an existing id', () => {
    const db = openDb(':memory:');
    try {
      deleteAll(db);
      const created = insertDrawing(db, makeDoc({ title: 'Before' }));
      db.query('UPDATE drawings SET updated_at = ? WHERE id = ?').run(1, created.id);

      const next = makeDoc({ title: 'After', cols: 12, rows: 9 });
      const result = updateDrawing(db, created.id, next);
      expect(result).not.toBeNull();
      expect(result!.id).toBe(created.id);
      expect(result!.updatedAt).toBeGreaterThan(1);

      const row = getDrawingRow(db, created.id);
      expect(row!.doc).toEqual(next);
      expect(row!.updatedAt).toBe(result!.updatedAt);

      const meta = listDrawingsMeta(db).find(m => m.id === created.id)!;
      expect(meta.title).toBe('After');
      expect(meta.cols).toBe(12);
      expect(meta.rows).toBe(9);
    } finally {
      db.close();
    }
  });

  it('should return null when updating an unknown id', () => {
    const db = openDb(':memory:');
    try {
      expect(updateDrawing(db, 'nope', makeDoc())).toBeNull();
    } finally {
      db.close();
    }
  });
});

describe('deleteDrawingRow', () => {
  it('should return true when a row is deleted and false on a second delete', () => {
    const db = openDb(':memory:');
    try {
      deleteAll(db);
      const { id } = insertDrawing(db, makeDoc());
      expect(deleteDrawingRow(db, id)).toBe(true);
      expect(getDrawingRow(db, id)).toBeNull();
      expect(deleteDrawingRow(db, id)).toBe(false);
    } finally {
      db.close();
    }
  });
});

/** Helper: clear the seed rows so each behavioural test starts from a known state. */
function deleteAll(db: import('bun:sqlite').Database): void {
  db.query('DELETE FROM drawings').run();
}
