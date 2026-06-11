# src/render/

## Purpose
Framework-agnostic Canvas2D paint routines. Each takes a `CanvasRenderingContext2D`
plus view dimensions, so the same code targets the on-screen `<canvas>`, an
`OffscreenCanvas` for PNG export, and (via a future adapter) a `pdf-lib` page.

## Key abstractions
- **`paintEditor(ctx, doc, opts)`** — the editor view: workspace checker, grid,
  A1 headers, painted cells, and the two-tone hover ring. `ctx` is assumed already
  transformed for DPR; `viewW`/`viewH` are CSS px.
- **`paintPuzzle(ctx, doc, opts)`** — the blank worksheet (grid + headers, no fills)
  used by print, PDF export, and thumbnails.
- **`renderThumbnail(doc, size)`** — synchronous data-URL PNG; allocates its own
  `<canvas>`. Returns `''` when there is no DOM (test/SSR guard).

## Concurrency model
Synchronous and stateless; no shared state.

## Resource lifecycle
`paintEditor`/`paintPuzzle` draw into a caller-owned `ctx`. `renderThumbnail`
allocates a throwaway `<canvas>` per call (garbage-collected).

## Invariants & gotchas
- `paintEditor` expects `ctx` already `setTransform`'d for `devicePixelRatio`; passing
  device pixels as `viewW`/`viewH` double-scales.
- Colors arrive as resolved strings — callers read CSS tokens via `getComputedStyle`.
  This module never reads the DOM or tokens itself, which is what keeps it
  framework-agnostic.
- The `+0.5` offsets on grid lines are deliberate, for crisp 1px strokes.

## Dependencies
- [[shared]] — `Document`.
- [[model]] — `coords.columnLabel`.
