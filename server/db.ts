import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Document, DrawingMeta, StoredDrawing } from '../shared/types';
import { SEED_DOCUMENTS } from './seed';

/**
 * Open the SQLite database at `path` (":memory:" in tests), apply the
 * durability/concurrency PRAGMAs, ensure the schema exists, and seed the
 * built-in sample drawings on a first (empty) boot.
 */
export function openDb(path: string): Database {
  // SQLite creates the file but not missing parent dirs — ensure the data
  // directory exists (e.g. /opt/gcb/data on first boot). Skip for in-memory tests.
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }
  const db = new Database(path);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;');
  migrate(db);
  seedIfEmpty(db);
  return db;
}

/** Create the `drawings` table if it does not already exist (idempotent). */
export function migrate(db: Database): void {
  db.run(`
    CREATE TABLE IF NOT EXISTS drawings (
      id         TEXT    PRIMARY KEY,
      title      TEXT    NOT NULL,
      updated_at INTEGER NOT NULL,
      cols       INTEGER NOT NULL,
      rows       INTEGER NOT NULL,
      payload    TEXT    NOT NULL
    )
  `);
}

/** Insert the 6 sample drawings iff the table is currently empty. */
export function seedIfEmpty(db: Database): void {
  const row = db.query('SELECT count(*) AS n FROM drawings').get() as { n: number };
  if (row.n > 0) return;
  const seedAll = db.transaction((docs: Document[]) => {
    for (const doc of docs) insertDrawing(db, doc);
  });
  seedAll(SEED_DOCUMENTS);
}

/**
 * List drawing metadata, newest first. Never reads the `payload` column, so
 * a gallery list never parses any JSON.
 */
export function listDrawingsMeta(db: Database): DrawingMeta[] {
  const rows = db
    .query(
      'SELECT id, title, updated_at AS updatedAt, cols, rows FROM drawings ORDER BY updated_at DESC',
    )
    .all() as DrawingMeta[];
  return rows;
}

/** Fetch one full drawing (parsing the stored payload) or null if absent. */
export function getDrawingRow(db: Database, id: string): StoredDrawing | null {
  const row = db
    .query('SELECT id, updated_at AS updatedAt, payload FROM drawings WHERE id = ?')
    .get(id) as { id: string; updatedAt: number; payload: string } | null;
  if (row == null) return null;
  return { id: row.id, doc: JSON.parse(row.payload) as Document, updatedAt: row.updatedAt };
}

/** Insert a new drawing; the server mints the id and timestamp. */
export function insertDrawing(db: Database, doc: Document): { id: string; updatedAt: number } {
  const id = crypto.randomUUID();
  const updatedAt = Date.now();
  db.query(
    'INSERT INTO drawings (id, title, updated_at, cols, rows, payload) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(id, doc.title, updatedAt, doc.cols, doc.rows, JSON.stringify(doc));
  return { id, updatedAt };
}

/** Replace an existing drawing's payload + denormalised columns; null if id absent. */
export function updateDrawing(
  db: Database,
  id: string,
  doc: Document,
): { id: string; updatedAt: number } | null {
  const updatedAt = Date.now();
  const info = db
    .query('UPDATE drawings SET title = ?, updated_at = ?, cols = ?, rows = ?, payload = ? WHERE id = ?')
    .run(doc.title, updatedAt, doc.cols, doc.rows, JSON.stringify(doc), id);
  if (info.changes === 0) return null;
  return { id, updatedAt };
}

/** Delete a drawing by id; false if no row matched. */
export function deleteDrawingRow(db: Database, id: string): boolean {
  const info = db.query('DELETE FROM drawings WHERE id = ?').run(id);
  return info.changes > 0;
}
