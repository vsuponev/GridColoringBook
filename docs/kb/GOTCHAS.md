# Gotchas

Cross-cutting landmines. Each entry: the trap, then the correct approach.

## Build / tooling
- **`tsc` without `--noEmit` poisons the dev server.** Running `tsc -b` or any bare
  `tsc` emits `.js` files next to the `.tsx` sources; Vite's resolver then prefers the
  `.js` and HMR silently serves stale modules, so edits appear to do nothing. Always
  use `tsc --noEmit` (the `build` script does). If edits stop taking effect, delete
  the shadow files: `find src -name '*.js'`. `tsconfig.json` sets `"noEmit": true`.

## Lifecycle / state
- **Mutating a `Document` in place breaks undo.** `useUndoStack.set` bails on
  `Object.is(next, present)`, and `replace()` extends the current entry. Always go
  through the `model/document.ts` helpers, which return new objects.
- **Store writes that skip `emit()` vanish.** Reassigning the `store.ts` `state`
  singleton without calling `emit()` neither persists to `localStorage`
  (`gcb:state:v1`) nor notifies subscribers.
- **`removePaletteColor` re-indexes cells.** It shifts every cell index above the
  removed one down by one; any retained `activeIdx` or selection must be clamped, or it
  will point at the wrong color.

## Concurrency (React)
- **`StrictMode` double-runs effects in dev.** Keep every effect idempotent and make
  sure it removes its listeners and clears its timers on cleanup (`Editor` autosave,
  `Print` `ResizeObserver`, `GridCanvas` long-press timer all do this).

## Touch / canvas
- **`GridCanvas` needs `touch-action: none`.** Without that CSS rule the browser
  intercepts the gestures and pan / long-press break. Long-press (300 ms) = erase and
  two-finger / middle-mouse pan are implemented manually; page pinch-zoom is
  deliberately left alone.

## Color / image import
- **`imageImport` constants are derived, not tuned.** `CHROMA_WEIGHT` and the chroma
  noise floor come from `DEFAULT_PALETTE` geometry via `deriveMatchingConstraints`.
  Editing the palette without re-deriving breaks low-chroma-to-neutral matching (dark
  JPEG noise bleeding into navy/maroon/teal); the calibration tests guard this.

## Theming
- **No `data-theme`.** Theme is OS-driven (`prefers-color-scheme`) only. `tokens.css`
  holds light/dark; `renderThumbnail` reads `matchMedia` directly. Don't add a manual
  toggle without reworking that path.
