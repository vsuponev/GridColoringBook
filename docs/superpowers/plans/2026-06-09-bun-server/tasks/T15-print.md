# Task T15: Migrate Print (async load)

## References
- Read: ../shared/architecture.md, ../shared/conventions.md, ../shared/interfaces.md
- Read: ../knowledge/typecheck.md, ../knowledge/run-frontend-tests.md, ../knowledge/commit.md

## Dependencies
- Depends on: T09 (`src/state/drawingsStore.ts` — provides `useDrawing(id)`)
- Depended on by: T16 (deletes `src/state/store.ts` once all consumers — Gallery/GalleryCard, Editor, Print — are migrated)

## Scope
**Files:**
- Modify: `src/routes/Print.tsx`

**BOUNDARY — you MUST NOT modify any files outside this list.**
No test file is added by this task. Do NOT touch `src/state/store.ts`, `src/state/drawingsStore.ts`,
`src/routes/Print.css`, or any other route/component.

## Positive Constraints (DO)
- Replace the synchronous `getDrawing` import from `~/state/store` with `useDrawing` from `~/state/drawingsStore`.
- Obtain the document via the reactive hook: `const { data, status } = useDrawing(id); const doc = data?.doc;`.
- Add a **loading** branch (`status === 'loading'`) that renders BEFORE the existing not-found (`!doc`) branch,
  so a still-loading fetch never flashes the "not found" message.
- Keep every existing layout / paint / mode-decision detail unchanged once `doc` resolves: the
  `useEffect` title sync, the `useLayoutEffect` combined/split decision, `PuzzleGrid`, `Legend`, `PrintToolbar`,
  the `footnote`, refs, and all CSS class names stay exactly as they are.
- Keep `import type { Document } from 'shared/types';` (still used by `PuzzleGrid` / `Legend` prop types).
- Route code imports drawing data ONLY from `~/state/drawingsStore` (architecture rule: routes never import
  `~/api/client` directly; the GalleryCard exception does not apply here).

## Negative Constraints (DO NOT)
- DO NOT import from `~/state/store` (this task removes the last Print dependency on it).
- DO NOT import from `~/api/client`.
- DO NOT change the hook-call order or wrap hooks in conditionals — `useDrawing`, `useState`, `useEffect`,
  `useLayoutEffect` must all run unconditionally on every render, exactly as today (the early `return` for the
  loading / not-found branches stays AFTER all top-level hook calls, as the existing `!doc` return already is).
- DO NOT alter `PuzzleGrid`, `Legend`, or `PrintToolbar` bodies.
- DO NOT add a test file, snapshot, or new dependency.
- DO NOT run `tsc` without `--noEmit` (emitting `.js` shadows breaks Vite — see `docs/kb/GOTCHAS.md`).
- DO NOT `git add -A` / `git add .`; stage only `src/routes/Print.tsx`.

## Implementation Steps

This task is a behavior-light wiring change (swap a synchronous store read for an async hook + add a loading
branch) with no unit test added. Per the plan's pure-wiring guidance, the test cycle is replaced by a
`tsc --noEmit` verification step (Step 3) plus an explicit before/after diff review.

- [ ] **Step 1: Replace the import.**
  In `src/routes/Print.tsx`, change the store import to the reactive store hook.

  BEFORE (current line 7):
  ```typescript
  import { getDrawing } from '~/state/store';
  ```

  AFTER:
  ```typescript
  import { useDrawing } from '~/state/drawingsStore';
  ```

  Leave the surrounding imports unchanged. For reference, the full import block at the top of the file after
  this step is:
  ```typescript
  import { useEffect, useLayoutEffect, useRef, useState } from 'react';
  import { Link, useParams, useSearchParams } from 'react-router-dom';
  import type { Document } from 'shared/types';
  import { buildLegend } from '~/model/document';
  import { paintPuzzle } from '~/render/paintPuzzle';
  import { friendlyName } from '~/model/friendly-names';
  import { useDrawing } from '~/state/drawingsStore';
  import './Print.css';
  ```

- [ ] **Step 2: Resolve the doc via the hook + add a loading branch.**

  2a. Replace the synchronous doc lookup inside `Print()`.

  BEFORE (current lines 14–19):
  ```typescript
  export function Print() {
    const { id = '' } = useParams();
    const [params] = useSearchParams();
    const wantsPdf = params.get('pdf') === '1';
    const doc = getDrawing(id)?.doc;
  ```

  AFTER:
  ```typescript
  export function Print() {
    const { id = '' } = useParams();
    const [params] = useSearchParams();
    const wantsPdf = params.get('pdf') === '1';
    const { data, status } = useDrawing(id);
    const doc = data?.doc;
  ```

  2b. Add the loading branch immediately BEFORE the existing not-found branch.

  BEFORE (current lines 74–81):
  ```typescript
  if (!doc) {
    return (
      <div className="print-shell-error">
        <h2>Drawing not found.</h2>
        <Link to="/" className="btn btn-primary">Back to gallery</Link>
      </div>
    );
  }
  ```

  AFTER:
  ```typescript
  if (status === 'loading') {
    return (
      <div className="print-shell-error">
        <h2>Loading…</h2>
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="print-shell-error">
        <h2>Drawing not found.</h2>
        <Link to="/" className="btn btn-primary">Back to gallery</Link>
      </div>
    );
  }
  ```

  Everything between (the two `useEffect`/`useLayoutEffect` hooks at lines 27–72) and everything after
  (the `footnote`, the returned `print-shell` JSX, and the `PrintToolbar` / `PuzzleGrid` / `Legend` helper
  components) stays byte-for-byte unchanged. The loading and not-found returns remain AFTER all top-level hook
  calls, preserving hook order.

- [ ] **Step 3: Type-check (replaces the TDD cycle for this pure-wiring task).**
  Run the frontend type-check (from `../knowledge/typecheck.md`):
  ```
  bunx tsc --noEmit
  ```
  Expected: no output, exit code 0. This confirms `useDrawing` is imported correctly, `data?.doc` is typed
  `Document | undefined`, the `status === 'loading'` comparison is valid against `AsyncStatus`, and no stale
  `getDrawing`/`~/state/store` reference remains.

  > If `src/state/drawingsStore.ts` (T09) is not yet present in the working tree, this step will fail to resolve
  > the import — that means the T09 dependency is unmet; do NOT proceed or stub it. Resolve the dependency first.

- [ ] **Step 4: Sanity-run the frontend test suite (no new tests; confirm nothing regressed).**
  From `../knowledge/run-frontend-tests.md`:
  ```
  bun run test
  ```
  Expected: Vitest summary with all tests passing (exit 0). This task adds no tests; the run only confirms the
  edit did not break an existing suite that imports the Print route or the store.

- [ ] **Step 5: Commit (stage ONLY this task's file).**
  From `../knowledge/commit.md` (work happens on the `feat/bun-server` branch; never `git add -A`):
  ```
  git add src/routes/Print.tsx
  git commit -m "refactor(client): migrate Print route to async useDrawing

  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
  ```

## Acceptance Criteria
- [ ] `src/routes/Print.tsx` imports `useDrawing` from `~/state/drawingsStore` and no longer imports anything
  from `~/state/store`.
- [ ] `Print()` resolves the document via `const { data, status } = useDrawing(id); const doc = data?.doc;`
  (matches `useDrawing` in shared/interfaces.md exactly: returns `{ data: StoredDrawing | null; status: AsyncStatus; error: Error | null }`).
- [ ] A `status === 'loading'` branch returns a loading view and is placed BEFORE the `!doc` not-found branch.
- [ ] All top-level hook calls (`useDrawing`, `useState`, `useEffect`, `useLayoutEffect`) run unconditionally
  and in the same order as before; the early returns remain after them.
- [ ] Layout, paint, mode-decision logic, refs, CSS class names, `PuzzleGrid`, `Legend`, and `PrintToolbar` are
  unchanged from the original.
- [ ] `bunx tsc --noEmit` passes with no output (exit 0).
- [ ] `bun run test` passes (exit 0); no test file added.
- [ ] Matches shared/interfaces.md exactly (the `useDrawing` signature it consumes).
- [ ] No files outside Scope modified (only `src/routes/Print.tsx` staged and committed).
