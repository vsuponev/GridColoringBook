# Cross-cutting patterns

Architectural patterns that span several modules. Each module's own `INDEX.md` covers
its slice; this file describes the seams between them.

## The `.gcp` `Document` as the universal contract
`shared/types.Document` is the single data structure the whole app moves around. It
flows: [[model]] produces immutable updates → [[state]] persists it → [[render]] paints
it → [[routes]] / [[components]] edit it. The sparse `CellMap` (`"col,row"` →
palette index) and the rule that updates return **new** objects are load-bearing: undo
(`useUndoStack`) and React re-render detection both rely on referential change.
Participants: shared, model, state, render, routes, components.

## Framework-agnostic Canvas2D rendering
`paintEditor`, `paintPuzzle`, and `renderThumbnail` accept a
`CanvasRenderingContext2D` plus view dimensions and never touch React, the DOM, or CSS
tokens. Callers — `GridCanvas` (screen), `Print` (worksheet), `GalleryCard`
(thumbnail), and the `Editor` PNG export — resolve CSS tokens and own the canvas and
its DPR transform. This is what lets one paint path serve screen, PNG, and a planned
`pdf-lib` adapter. Participants: render, components, routes.

## Per-stroke undo grouping
A single drag must be one undo entry. The mechanism spans three modules:
[[app-shell]] `useUndoStack` exposes `set` (push) and `replace` (mutate top);
[[components]] `GridCanvas` emits `onStrokeStart` / `onApply` / `onStrokeEnd`; and
[[routes]] `Editor` holds `strokeBoundaryRef` to route the first apply to `set` and the
rest to `replace`. Any new multi-cell tool must use the same three-call protocol.
Participants: app-shell, components, routes.

## Design-token theming
`src/styles/tokens.css` is the single source for color, type, spacing, and motion;
every component stylesheet references tokens by `var()` name and hard-codes nothing.
Theme follows the OS `prefers-color-scheme` with light/dark variants co-located in the
tokens file — there is no in-app toggle. Participants: styles plus all components and
routes.
