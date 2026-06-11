# src/routes/

## Purpose
The three route surfaces — Gallery (`/`), Editor (`/d/:id`), Print
(`/d/:id/print`). They own document state, talk to the server through the reactive
[[state]] store (loading / error / not-found UI included), and wire the
[[components]] together.

## Key abstractions
- **`Gallery`** — lists drawings via `useDrawings()` (renders loading + error states);
  async create, import `.gcp`, import-from-image, duplicate, delete, and a context menu.
  Cards receive a `DrawingMeta` (no full doc).
- **`Editor`** — a **loader/view split**: `Editor` calls `useDrawing(id)` and renders
  loading / error / not-found, then mounts `EditorView` (keyed by `id`) with the loaded
  doc. `EditorView` seeds `useUndoStack`, owns `tool`/`activeIdx`/`hover`, per-stroke undo
  grouping (`strokeBoundaryRef`), keyboard shortcuts (B/E/G/I, Ctrl+Z/Ctrl+Y), and an
  async debounced autosave (600 ms) with a "save failed — retry" affordance.
- **`Print`** — `useDrawing(id)` (loading branch ahead of not-found); data-driven
  combined-vs-split page layout with hysteresis; paints the blank grid (`paintPuzzle`)
  plus `buildLegend`. `?pdf=1` relabels the action button.

## Concurrency model
React, single-threaded. `Editor` autosave and `Print` layout decisions run in effects
backed by `ResizeObserver` and timers. Data reads come from the [[state]] hooks, which
fetch in cancellation-guarded effects.

## Resource lifecycle
`EditorView` clears its save timer (and the retry timer) on unmount / dependency change
and adds/removes the keydown listener. `Print` attaches a `ResizeObserver` plus
`beforeprint`/`afterprint` listeners and disconnects them. `Editor`'s `key={id}` remounts
`EditorView` on navigation between drawings, giving a fresh undo stack.

## Invariants & gotchas
- **Stroke grouping**: `strokeBoundaryRef` flips `true` on `onStrokeStart`; the first
  `onApply` calls `set()` (push) and clears the flag; subsequent applies call
  `replace()` (mutate the top entry). Follow this pattern for any new multi-cell tool.
- **Autosave is async + optimistic**: a 600 ms trailing-edge debounce calls
  `saveDrawing`; an in-flight guard ignores a stale resolution if a newer edit was
  scheduled, and failures auto-retry (with a manual retry too). The undo stack is the
  source of truth, so a failed save never loses work. There is no flush-on-unmount, so
  very fast navigation can skip the last save. Creation is an explicit `createDrawing`
  (POST) — there is no "save an unknown id auto-creates it" path anymore (`PUT` is 404 on
  a missing id).
- `Print`'s `useLayoutEffect` lists `mode` in its deps so refs re-attach when the DOM
  flips between combined/split; the ±24 px hysteresis prevents flicker.

## Dependencies
- [[components]], [[model]], [[render]], [[state]], [[shared]].
- [[app-shell]] — `useUndoStack`.
