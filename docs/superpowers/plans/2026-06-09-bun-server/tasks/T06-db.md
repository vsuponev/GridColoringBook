# Task T06: SQLite data layer (`server/db.ts`)

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md, ../knowledge/run-server-tests.md, ../knowledge/commit.md
- Spec: ../../../specs/2026-06-09-bun-server-backend-design.md §6 (Data layer) and §5 (HTTP API contract / list ordering)

## Dependencies
- Depends on:
  - **T02** — `shared/types.ts` exports `StoredDrawing = { id: string; doc: Document; updatedAt: number }`
    (and already-present `Document`, `DrawingMeta`).
  - **T05** — `server/seed.ts` exports `SEED_DOCUMENTS: Document[]` (exactly 6 valid sample drawings).
- Depended on by:
  - **T11** — `server/routes/drawings.ts` (CRUD handlers call these db functions).
  - **T12** — `server/index.ts` (composition root calls `openDb`).

## Scope
**Files:**
- Create: `server/db.ts`
- Create (Test): `server/db.test.ts`

**BOUNDARY — you MUST NOT modify any files outside this list.**
Do NOT edit `shared/types.ts` (owned by T02), `server/seed.ts` (owned by T05), `tsconfig.server.json`,
`package.json`, or any `src/**` file.

## Positive Constraints (DO)
- DO import the SQLite driver as `import { Database } from 'bun:sqlite';`.
- DO import seed data as `import { SEED_DOCUMENTS } from './seed';` (relative import within `server/`).
- DO import shared types as type-only: `import type { Document, DrawingMeta, StoredDrawing } from '../shared/types';`
  (`verbatimModuleSyntax` is on — type-only imports must use `import type`).
- DO match the FROZEN signatures from `../shared/interfaces.md` verbatim (names, params, return types).
- DO use the exact schema from `../shared/interfaces.md`:
  `drawings(id TEXT PRIMARY KEY, title TEXT NOT NULL, updated_at INTEGER NOT NULL, cols INTEGER NOT NULL, rows INTEGER NOT NULL, payload TEXT NOT NULL)`.
- DO apply PRAGMAs in `openDb` via `db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;")` then call
  `migrate(db)` then `seedIfEmpty(db)` then `return db`.
- DO use parameterised prepared statements (`db.query(sql)` / `db.prepare(sql)` with `?` placeholders) for
  every query that takes input. NEVER string-concatenate values into SQL.
- DO mint ids with `crypto.randomUUID()` and timestamps with `Date.now()` (epoch milliseconds).
- DO wrap the seed insert in `db.transaction(...)` (one transaction for all 6 inserts).
- DO denormalise `cols`/`rows`/`title` from the `Document` on every write, and store `JSON.stringify(doc)` in `payload`.
- DO map `listDrawingsMeta` rows to `DrawingMeta` (the `updated_at` column aliased to `updatedAt`) so the
  shape exactly matches `{ id, title, updatedAt, cols, rows }`.
- DO test with an in-memory DB only: `openDb(':memory:')`. Never write to disk.

## Negative Constraints (DO NOT)
- DO NOT read the `payload` column inside `listDrawingsMeta` (it must `SELECT id, title, updated_at, cols, rows`
  only — never the JSON payload; see spec §5).
- DO NOT import anything from `~/*` (the `~` alias is client-only and undefined in `tsconfig.server.json`).
- DO NOT import `~/model/document` or any `src/**` module in the test — build documents with the local
  `makeDoc` factory below (server tests must run under `bun test`, not Vitest, and must not depend on the
  client alias graph).
- DO NOT add any HTTP, React, or DOM logic here. `db.ts` knows nothing about `Request`/`Response`.
- DO NOT use `git add -A` / `git add .` — stage only this task's two files by explicit path.

## Implementation Steps

- [ ] **Step 1: Write the failing test file `server/db.test.ts`.**
  Write this file verbatim:

  ```typescript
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
  ```

- [ ] **Step 2: Run the test and watch it FAIL.**
  Command (from `../knowledge/run-server-tests.md`):
  ```
  bun test server/db.test.ts
  ```
  Expected failure: the suite fails to resolve `./db` because `server/db.ts` does not exist yet
  (Bun reports `Cannot find module './db'` / `error: Could not resolve: "./db"`), exit code non-zero.

- [ ] **Step 3: Implement `server/db.ts`.**
  Write this file verbatim:

  ```typescript
  import { Database } from 'bun:sqlite';
  import type { Document, DrawingMeta, StoredDrawing } from '../shared/types';
  import { SEED_DOCUMENTS } from './seed';

  /**
   * Open the SQLite database at `path` (":memory:" in tests), apply the
   * durability/concurrency PRAGMAs, ensure the schema exists, and seed the
   * built-in sample drawings on a first (empty) boot.
   */
  export function openDb(path: string): Database {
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
  ```

- [ ] **Step 4: Run the test and watch it PASS.**
  Command:
  ```
  bun test server/db.test.ts
  ```
  Expected: bun:test summary with all tests passing (8 `it` blocks across 6 `describe` groups,
  `8 pass`, `0 fail`), exit code 0.

  Then type-check the server tree (from `../knowledge/typecheck.md`):
  ```
  bunx tsc -p tsconfig.server.json --noEmit
  ```
  Expected: no output, exit 0.

- [ ] **Step 5: Commit ONLY this task's two files.**
  ```
  git add server/db.ts server/db.test.ts
  git commit -m "feat(server): SQLite data layer with seed-on-empty and CRUD

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```
  (Work happens on `feat/bun-server`; never commit to `master`. Do NOT `git add -A`.)

## Acceptance Criteria
- [ ] `server/db.ts` exports `openDb`, `migrate`, `seedIfEmpty`, `listDrawingsMeta`, `getDrawingRow`,
      `insertDrawing`, `updateDrawing`, `deleteDrawingRow` with signatures matching `../shared/interfaces.md` exactly.
- [ ] Table schema matches `../shared/interfaces.md` exactly:
      `drawings(id TEXT PK, title TEXT NOT NULL, updated_at INTEGER NOT NULL, cols INTEGER NOT NULL, rows INTEGER NOT NULL, payload TEXT NOT NULL)`.
- [ ] `openDb` applies `PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;` then `migrate` then `seedIfEmpty`.
- [ ] `seedIfEmpty` inserts the 6 `SEED_DOCUMENTS` only when the table is empty, inside one `db.transaction`.
- [ ] `listDrawingsMeta` is `ORDER BY updated_at DESC`, returns `DrawingMeta[]`, and never reads `payload`.
- [ ] `getDrawingRow` returns `StoredDrawing` (with `doc` from `JSON.parse(payload)`) or `null`.
- [ ] `insertDrawing` mints `crypto.randomUUID()` + `Date.now()`; `updateDrawing` bumps `Date.now()` and
      returns `null` when `info.changes === 0`; `deleteDrawingRow` returns `info.changes > 0`.
- [ ] All SQL uses `?` placeholders / prepared statements — no string concatenation of values.
- [ ] `bun test server/db.test.ts` passes (exit 0); `bunx tsc -p tsconfig.server.json --noEmit` is clean (exit 0).
- [ ] No files outside the Scope list were modified.
