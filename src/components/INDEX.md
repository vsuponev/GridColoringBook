# src/components/

## Purpose
React UI primitives, each paired with a `.css` file that references design tokens.
Components are controlled/presentational — they take props and callbacks and hold
only local UI state; `Document` mutations happen up in [[routes]].

## Key abstractions
- **`GridCanvas`** — the editor canvas. Pointer-driven paint/erase/bucket/eyedropper
  with Bresenham line-fill between move events, two-finger + middle-mouse pan, and
  long-press (300 ms) = erase. Emits `onStrokeStart` / `onApply` / `onStrokeEnd` for
  undo grouping.
- **`Toolbar` / `PalettePanel` / `StatusBar`** — editor chrome. `PalettePanel` is the
  swatch radiogroup (click = use, double-click = edit) and the signature "Selected"
  active-swatch indicator.
- **`Dialog`** — portal-based modal; dismiss on Esc or a backdrop click whose press
  *and* release both land on the backdrop (so a text selection dragged out of the
  dialog does not close it). `ConfirmDialog`, `NewDialog`, `ResizeDialog`,
  `ColorEditDialog`, and `ImportImageDialog` build on it.
- **`ColorEditDialog`** — HSL mixer with generated harmony "picks" (curated fallback
  when the current color is degenerate gray / near-black / near-white).
- **`ImportImageDialog`** — wraps [[model]] `imageImport`: decode → sample → live
  preview, with fit / dither / brightness / contrast / saturation controls.
- **`GalleryCard`** — gallery thumbnail card. Takes a `DrawingMeta` (not a full doc) and
  resolves its own thumbnail: reads the `gcb:thumb:<id>:<updatedAt>` `localStorage` cache,
  and on a miss fetches the drawing (`getDrawing` from [[api]]) → `renderThumbnail` →
  caches it. Tilt + long-press context menu. Size label comes from the meta's `cols`/`rows`.
- **`AuthDialog`** — a family-password prompt; **defined but not yet wired into any
  route** (planned; referenced only in the design spec).

## Concurrency model
React render model, single-threaded. `GridCanvas` keeps gesture state in refs
(`longPressRef`, `panRef`, `touchPointsRef`) to avoid re-render churn mid-stroke.

## Resource lifecycle
Components register window listeners (keydown, pointer) and timers in effects and
remove them on unmount. `Dialog` uses `createPortal` into `document.body`.
`ImportImageDialog` cancels in-flight decodes via a `cancelled` flag.

## Invariants & gotchas
- `GridCanvas` requires `touch-action: none` (CSS) or the browser steals pan and
  long-press. Page pinch-zoom is intentionally **not** intercepted.
- Undo-grouping contract: a stroke = `onStrokeStart` → one or more `onApply` →
  `onStrokeEnd`. Bucket and eyedropper fire their own start/end. Breaking this splits
  or merges undo entries (see [[routes]], [[app-shell]]).
- `ColorEditDialog`'s hex input is synced from the sliders only when it doesn't
  already represent the current hex, so it never clobbers what the user is typing.

## Dependencies
- [[model]] — `document`, `coords`, `palette`, `friendly-names`, `imageImport`.
- [[render]] — `paintEditor`, `renderThumbnail`.
- [[api]] — `getDrawing` (GalleryCard's on-demand thumbnail fetch).
- [[shared]] — `Document`, `PaletteColor`, `DrawingMeta`.
