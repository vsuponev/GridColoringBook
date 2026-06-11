# src/ (app-shell)

## Purpose
Application bootstrap, routing, and shared React hooks. `main.tsx` mounts React and
global CSS; `App.tsx` defines the routes; `hooks/` holds React-specific helpers.
(Sibling source directories — `model/`, `render/`, `state/`, `components/`, `routes/`,
`styles/` — are documented in their own `INDEX.md` files.)

## Key abstractions
- **`App.tsx`** — the `BrowserRouter` route table: `/` (Gallery), `/d/:id` (Editor),
  `/d/:id/print` (Print), and `*` → Gallery.
- **`main.tsx`** — `createRoot` + `StrictMode` + `BrowserRouter`; imports the global
  CSS (`tokens.css`, `app.css`, `print.css`) and `Dialog.css`.
- **`hooks/useUndoStack<T>`** — a past/present/future stack: `set` (push a new entry),
  `replace` (mutate the current entry without pushing — the basis of per-stroke
  grouping), `undo`/`redo`/`reset`, and `canUndo`/`canRedo` flags.

## Concurrency model
React render model only.

## Resource lifecycle
The root is mounted once. `useUndoStack` state is component-local.

## Invariants & gotchas
- `StrictMode` double-invokes effects in development — effects here and throughout
  must be idempotent and clean up after themselves.
- `useUndoStack.set` bails when `Object.is(next, present)`, so it relies on [[model]]
  returning new references for real changes.
- `replace()` exists specifically so a drag stroke is a single undo entry: `set()`
  starts a new entry, `replace()` extends it (see [[routes]], [[components]]).

## Dependencies
- [[routes]], [[components]] (`Dialog.css`), and the `styles/` design tokens.
