# Task T02: Shared StoredDrawing type

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md, ../knowledge/commit.md

## Dependencies
- Depends on: none
- Depended on by: T04, T05, T06, T08, T09, T11, T13, T14, T15

## Scope
**Files:**
- Modify: `shared/types.ts`

**BOUNDARY — you MUST NOT modify any files outside this list.**

This is the single, canonical home for the `StoredDrawing` type that both the server (`server/db.ts`)
and the client (`src/api/client.ts`, `src/state/drawingsStore.ts`) will import. The type is being relocated
here from `src/data/mockDrawings.ts`.

## Positive Constraints (DO)
- Read `shared/types.ts` first; preserve every existing export exactly as written.
- Append the new `StoredDrawing` type alias at the end of the file, after the existing `DrawingMeta` export.
- Match the FROZEN INTERFACE verbatim:
  `export type StoredDrawing = { id: string; doc: Document; updatedAt: number };`
- Keep the file as pure type declarations — no runtime logic, no imports (the file is self-contained;
  `Document` is declared in the same file).

## Negative Constraints (DO NOT)
- Do NOT modify, reorder, rename, or reformat any of the existing exports
  (`PaletteColor`, `CellMap`, `Document`, `DrawingMeta`).
- Do NOT add any `import` / `export ... from` statements — `Document` is already declared locally in this file.
- Do NOT touch `src/data/mockDrawings.ts`. It still declares its own local `StoredDrawing` (line 153) during
  the migration; the duplicate is intentional and is removed in T16. Leaving it is correct, not a bug.
- Do NOT touch any other file (no server files, no client files, no `INDEX.md`).
- Do NOT run `tsc` without `--noEmit` (emitting `.js` shadows breaks Vite — see `docs/kb/GOTCHAS.md`).

## Implementation Steps

This is a pure-type change with no runtime behavior, so the test cycle is replaced by a `tsc --noEmit`
verification step (per the plan format rules).

- [ ] **Step 1: Read the current file.**
  Read `shared/types.ts` in full so the append target is the real current content. Current content (for reference — confirm against the live file before editing):
  ```typescript
  // Canonical document shape. Identical to the desktop .gcp schema.

  export type PaletteColor = {
    /** stored name; used as legend label */
    name: string;
    /** "#rrggbb" lowercase hex */
    rgb: string;
  };

  /** key: "col,row" (0-indexed); value: palette index */
  export type CellMap = Record<string, number>;

  export type Document = {
    version: 1;
    title: string;
    cols: number;
    rows: number;
    palette: PaletteColor[];
    cells: CellMap;
  };

  export type DrawingMeta = {
    id: string;
    title: string;
    updatedAt: number;
    cols: number;
    rows: number;
  };
  ```

- [ ] **Step 2: Append the `StoredDrawing` type.**
  After the closing `};` of the existing `DrawingMeta` export, append exactly the following (a blank line
  separating it from `DrawingMeta`):
  ```typescript

  /** A persisted drawing: the canonical Document plus its server identity + last-saved timestamp. */
  export type StoredDrawing = {
    id: string;
    doc: Document;
    updatedAt: number;
  };
  ```
  The resulting full file must be:
  ```typescript
  // Canonical document shape. Identical to the desktop .gcp schema.

  export type PaletteColor = {
    /** stored name; used as legend label */
    name: string;
    /** "#rrggbb" lowercase hex */
    rgb: string;
  };

  /** key: "col,row" (0-indexed); value: palette index */
  export type CellMap = Record<string, number>;

  export type Document = {
    version: 1;
    title: string;
    cols: number;
    rows: number;
    palette: PaletteColor[];
    cells: CellMap;
  };

  export type DrawingMeta = {
    id: string;
    title: string;
    updatedAt: number;
    cols: number;
    rows: number;
  };

  /** A persisted drawing: the canonical Document plus its server identity + last-saved timestamp. */
  export type StoredDrawing = {
    id: string;
    doc: Document;
    updatedAt: number;
  };
  ```

- [ ] **Step 3: Type-check the frontend / shared project.**
  Run (from the repo root):
  ```
  bunx tsc --noEmit
  ```
  Expected: no output, exit code 0. (This validates `shared/types.ts` parses and that the still-present
  duplicate `StoredDrawing` in `src/data/mockDrawings.ts` does not collide — it is a separate module-local
  declaration, so there is no conflict. If `tsc` reports a duplicate-identifier or any other error, fix the
  appended block; do NOT edit `mockDrawings.ts`.)

- [ ] **Step 4: Commit (stage ONLY this task's file).**
  ```
  git add shared/types.ts
  git commit -m "feat(shared): add canonical StoredDrawing type

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```
  Confirm the commit contains exactly one file (`shared/types.ts`) and is on the `feat/bun-server` branch
  (NOT `master`).

## Acceptance Criteria
- [ ] `shared/types.ts` exports `StoredDrawing` matching `shared/interfaces.md` exactly:
  `export type StoredDrawing = { id: string; doc: Document; updatedAt: number };` (field names, types, and
  order: `id: string`, `doc: Document`, `updatedAt: number`).
- [ ] All pre-existing exports (`PaletteColor`, `CellMap`, `Document`, `DrawingMeta`) are unchanged.
- [ ] No `import`/`export ... from` statements added to `shared/types.ts`.
- [ ] `bunx tsc --noEmit` passes with no errors (exit 0).
- [ ] `src/data/mockDrawings.ts` is untouched (its local `StoredDrawing` remains; removed later in T16).
- [ ] The commit stages only `shared/types.ts` (no `git add -A`/`git add .`) and is on `feat/bun-server`.
- [ ] No files outside Scope modified.
