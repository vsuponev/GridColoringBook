# Task T05: Seed data

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md, ../knowledge/run-server-tests.md, ../knowledge/commit.md
- Read (source, do NOT modify): `src/data/mockDrawings.ts` (the 6 sample shapes + `paint` helper),
  `src/model/document.ts` (`emptyDocument`), `src/model/palette.ts` (`DEFAULT_PALETTE`),
  `src/model/coords.ts` (proves the model layer is DOM-free), `shared/types.ts` (`Document`).

## Dependencies
- Depends on: T02 (relocates `StoredDrawing` into `shared/types.ts`; not directly imported here but establishes
  the shared-types surface), T03/T04 era (the `server/` directory + `tsconfig.server.json` exist by now).
- Depended on by: T06 (`server/db.ts` `seedIfEmpty` imports `SEED_DOCUMENTS`).

## Scope
**Files:**
- Create: `server/seed.ts`
- Create (Test): `server/seed.test.ts`

**BOUNDARY — you MUST NOT modify any files outside this list.** In particular: do NOT edit
`src/data/mockDrawings.ts` (it is deleted later in T16, not here), `src/model/*`, `shared/types.ts`,
`tsconfig.server.json`, or `package.json`.

## Positive Constraints (DO)
- Export exactly `export const SEED_DOCUMENTS: Document[]` — a plain array of 6 valid `Document`s.
- Reuse the EXACT construction logic from `src/data/mockDrawings.ts`: copy the `paint` helper and the six
  shape builders (`FISH`, `HOUSE`, `RAINBOW`, `HEART`, `PUMPKIN`, `STAR`) verbatim, in the same order.
- Strip the `StoredDrawing` wrapper: `SEED_DOCUMENTS` holds bare `Document`s (no `id`, no `updatedAt`).
  The DB layer (T06 `insertDrawing`) mints `crypto.randomUUID()` + `Date.now()` per row.
- Import `emptyDocument` from `~/model/document` (the model layer is pure data — no React/DOM — so this is
  runtime-safe under Bun and does not drag DOM types into the server build). See inconsistency note below.
- `import type { Document } from '../shared/types';` (relative shared-types import per server convention).
- Test with `bun test` (this file imports model code but no `bun:sqlite`; still run it under the Bun runner
  alongside the rest of `server/`).

## Negative Constraints (DO NOT)
- Do NOT re-export or reference `StoredDrawing`, `MOCK_DRAWINGS`, `id`, or `updatedAt` from this module.
- Do NOT hand-write fresh cell coordinates — reuse the shape builders so the seed stays pixel-identical to
  today's gallery samples.
- Do NOT import anything from `bun:sqlite`, `react`, `~/state/*`, or any DOM API here.
- Do NOT add an `index`/default export; `SEED_DOCUMENTS` is the only export.
- Do NOT `git add -A` / `git add .` (unrelated in-flight work — KB `INDEX.md`, `CLAUDE.md` — is uncommitted).

## Implementation Steps

- [ ] **Step 1: Write the failing test `server/seed.test.ts`.**
  Full file:
  ```typescript
  import { describe, it, expect } from 'bun:test';
  import { SEED_DOCUMENTS } from './seed';

  describe('SEED_DOCUMENTS', () => {
    it('should contain exactly 6 sample drawings', () => {
      expect(SEED_DOCUMENTS).toHaveLength(6);
    });

    it('should expose every entry as a version-1 Document with a non-empty palette and a string title', () => {
      for (const doc of SEED_DOCUMENTS) {
        expect(doc.version).toBe(1);
        expect(Array.isArray(doc.palette)).toBe(true);
        expect(doc.palette.length).toBeGreaterThan(0);
        expect(typeof doc.title).toBe('string');
        expect(doc.title.length).toBeGreaterThan(0);
        expect(doc.cols).toBeGreaterThan(0);
        expect(doc.rows).toBeGreaterThan(0);
      }
    });

    it('should include at least one drawing with painted (non-empty) cells', () => {
      const anyPainted = SEED_DOCUMENTS.some(doc => Object.keys(doc.cells).length > 0);
      expect(anyPainted).toBe(true);
    });

    it('should not carry the StoredDrawing wrapper fields (no id/updatedAt on the documents)', () => {
      for (const doc of SEED_DOCUMENTS) {
        expect((doc as Record<string, unknown>).id).toBeUndefined();
        expect((doc as Record<string, unknown>).updatedAt).toBeUndefined();
      }
    });
  });
  ```

- [ ] **Step 2: Run the test and expect FAIL.**
  Command:
  ```
  bun test server/seed.test.ts
  ```
  Expected: failure because `./seed` does not exist yet — Bun reports a module-resolution error such as
  `error: Cannot find module './seed' from '.../server/seed.test.ts'` (or equivalent), exit code 1. No
  assertions run.

- [ ] **Step 3: Implement `server/seed.ts` (minimal, complete).**
  This copies the `paint` helper and the six shape builders verbatim from `src/data/mockDrawings.ts`,
  drops `MOCK_DRAWINGS`/`StoredDrawing`/`id`/`updatedAt`, and exports the six bare `Document`s in order.
  Full file:
  ```typescript
  import type { Document } from '../shared/types';
  import { emptyDocument } from '~/model/document';

  /**
   * Built-in sample drawings used to seed an empty database (server/db.ts seedIfEmpty).
   * The shapes are relocated verbatim from the former src/data/mockDrawings.ts so the
   * seeded gallery is pixel-identical to the previous in-browser mock data. These are
   * bare Documents: the DB layer assigns id (crypto.randomUUID) and updatedAt (Date.now)
   * on insert.
   */

  function paint(doc: Document, plots: Array<[string, Array<[number, number]>]>): Document {
    const cells = { ...doc.cells };
    const paletteIdx = (name: string) =>
      doc.palette.findIndex(c => c.name === name);
    for (const [name, points] of plots) {
      const idx = paletteIdx(name);
      if (idx < 0) continue;
      for (const [c, r] of points) {
        cells[`${c},${r}`] = idx;
      }
    }
    return { ...doc, cells };
  }

  function FISH(): Document {
    let d = emptyDocument(14, 12, 'Fish');
    d = paint(d, [
      // body outline (navy)
      ['navy', [
        [2,4],[3,3],[4,3],[5,3],[6,3],[7,3],[8,3],
        [9,4],[10,5],[11,6],
        [10,7],[9,8],
        [8,8],[7,8],[6,8],[5,8],[4,8],[3,8],
        [2,7],
        // tail
        [12,3],[12,4],[12,5],[12,6],[12,7],[12,8],
        [11,4],[11,7],
      ]],
      // body fill (aqua)
      ['aqua', [
        [3,4],[4,4],[5,4],[6,4],[7,4],[8,4],[9,5],[10,6],
        [3,5],[4,5],[5,5],[6,5],[7,5],[8,5],[9,6],
        [3,6],[4,6],[5,6],[6,6],[7,6],[8,6],[9,7],
        [3,7],[4,7],[5,7],[6,7],[7,7],[8,7],
      ]],
      // eye
      ['black', [[4,5]]],
      ['white', [[5,5]]],
      // bubbles
      ['silver', [[2,2],[1,3]]],
    ]);
    return d;
  }

  function HOUSE(): Document {
    let d = emptyDocument(13, 12, 'Little House');
    d = paint(d, [
      // roof (maroon)
      ['maroon', [
        [6,1],
        [5,2],[6,2],[7,2],
        [4,3],[5,3],[6,3],[7,3],[8,3],
        [3,4],[4,4],[5,4],[6,4],[7,4],[8,4],[9,4],
      ]],
      // walls (silver)
      ['silver', [
        [3,5],[4,5],[5,5],[6,5],[7,5],[8,5],[9,5],
        [3,6],[4,6],[5,6],[6,6],[7,6],[8,6],[9,6],
        [3,7],[4,7],[5,7],[6,7],[7,7],[8,7],[9,7],
        [3,8],[4,8],[5,8],[6,8],[7,8],[8,8],[9,8],
        [3,9],[4,9],[5,9],[6,9],[7,9],[8,9],[9,9],
      ]],
      // door (olive)
      ['olive', [[6,7],[6,8],[6,9]]],
      // windows (yellow)
      ['yellow', [[4,6],[8,6]]],
      // grass (green)
      ['green', [
        [0,10],[1,10],[2,10],[3,10],[4,10],[5,10],[6,10],[7,10],[8,10],[9,10],[10,10],[11,10],[12,10],
      ]],
    ]);
    return d;
  }

  function RAINBOW(): Document {
    let d = emptyDocument(14, 9, 'Rainbow');
    const arcs: Array<[string, number]> = [
      ['red', 1], ['olive', 2], ['yellow', 3], ['green', 4], ['aqua', 5], ['blue', 6], ['purple', 7],
    ];
    for (const [color, r] of arcs) {
      const pts: Array<[number, number]> = [];
      for (let c = r; c < 14 - r; c++) pts.push([c, r]);
      pts.push([r, r], [13 - r, r]);
      if (r < 7) {
        pts.push([r - 1, r + 1], [14 - r, r + 1]);
      }
      d = paint(d, [[color, pts]]);
    }
    return d;
  }

  function HEART(): Document {
    let d = emptyDocument(11, 11, 'Heart');
    d = paint(d, [
      ['red', [
        [2,2],[3,2],         [7,2],[8,2],
        [1,3],[2,3],[3,3],[4,3],   [6,3],[7,3],[8,3],[9,3],
        [1,4],[2,4],[3,4],[4,4],[5,4],[6,4],[7,4],[8,4],[9,4],
        [2,5],[3,5],[4,5],[5,5],[6,5],[7,5],[8,5],
        [3,6],[4,6],[5,6],[6,6],[7,6],
        [4,7],[5,7],[6,7],
        [5,8],
      ]],
    ]);
    return d;
  }

  function PUMPKIN(): Document {
    let d = emptyDocument(11, 10, 'Pumpkin');
    d = paint(d, [
      // stem
      ['green', [[5,1],[5,2]]],
      // body (red used for orange substitute)
      ['red', [
        [2,3],[3,3],[4,3],[5,3],[6,3],[7,3],[8,3],
        [1,4],[2,4],[3,4],[4,4],[5,4],[6,4],[7,4],[8,4],[9,4],
        [1,5],[2,5],[3,5],[4,5],[5,5],[6,5],[7,5],[8,5],[9,5],
        [1,6],[2,6],[3,6],[4,6],[5,6],[6,6],[7,6],[8,6],[9,6],
        [2,7],[3,7],[4,7],[5,7],[6,7],[7,7],[8,7],
      ]],
      // eyes/mouth (black)
      ['black', [[3,5],[7,5],[3,6],[4,6],[5,6],[6,6],[7,6]]],
    ]);
    return d;
  }

  function STAR(): Document {
    let d = emptyDocument(11, 11, 'Star');
    d = paint(d, [
      ['yellow', [
        [5,1],
        [5,2],
        [4,3],[5,3],[6,3],
        [0,4],[1,4],[2,4],[3,4],[4,4],[5,4],[6,4],[7,4],[8,4],[9,4],[10,4],
        [1,5],[2,5],[3,5],[4,5],[5,5],[6,5],[7,5],[8,5],[9,5],
        [2,6],[3,6],[4,6],[5,6],[6,6],[7,6],[8,6],
        [3,7],[4,7],[5,7],[6,7],[7,7],
        [2,8],[3,8],[5,8],[7,8],[8,8],
        [1,9],[2,9],[8,9],[9,9],
      ]],
    ]);
    return d;
  }

  export const SEED_DOCUMENTS: Document[] = [
    FISH(),
    HOUSE(),
    RAINBOW(),
    HEART(),
    PUMPKIN(),
    STAR(),
  ];
  ```

- [ ] **Step 4: Run the test and expect PASS.**
  Command:
  ```
  bun test server/seed.test.ts
  ```
  Expected: bun:test summary with 4 passing tests (0 fail), exit code 0.

- [ ] **Step 5: Type-check the server project.**
  Command:
  ```
  bunx tsc -p tsconfig.server.json --noEmit
  ```
  Expected: no output, exit code 0. (If this fails on the `~/model/document` alias, see the inconsistency
  note — switch the import to the relative `../src/model/document` form, which the runtime + tsconfig both
  resolve, and re-run Steps 4 and 5.)

- [ ] **Step 6: Commit ONLY this task's files.**
  ```
  git add server/seed.ts server/seed.test.ts
  git commit -m "feat(server): add SEED_DOCUMENTS with the 6 sample drawings

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```

## Acceptance Criteria
- [ ] `server/seed.ts` exports `export const SEED_DOCUMENTS: Document[]` — matches shared/interfaces.md exactly.
- [ ] `SEED_DOCUMENTS.length === 6`, entries in the order Fish, Little House, Rainbow, Heart, Pumpkin, Star.
- [ ] Every entry is a bare `Document` (`version === 1`, non-empty `palette`, non-empty string `title`,
      positive `cols`/`rows`); none carries `id` or `updatedAt`.
- [ ] At least one entry has non-empty `cells`.
- [ ] Shape coordinates are byte-identical to the builders in `src/data/mockDrawings.ts` (copied verbatim).
- [ ] `bun test server/seed.test.ts` passes (4 tests), exit 0.
- [ ] `bunx tsc -p tsconfig.server.json --noEmit` passes, exit 0.
- [ ] No files outside Scope (`server/seed.ts`, `server/seed.test.ts`) modified; commit staged by explicit path.
