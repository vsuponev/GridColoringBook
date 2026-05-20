# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Grid Coloring Book is a self-hosted web app for creating color-by-coordinates puzzle worksheets. It's a rewrite of the [`GridColoringPages`](../GridColoringPages) Qt 6 desktop app, intended to run on a Raspberry Pi and be reachable from any device on the home LAN. The canonical `.gcp` file format is shared with the desktop app and round-trips losslessly.

The current code is the **frontend only**. The Fastify + SQLite backend described in the spec is stubbed by an in-browser store (`src/state/store.ts`) whose shape mirrors the eventual REST API — swapping in a real client should be a single import change.

## Source of truth

[`docs/superpowers/specs/2026-05-20-grid-coloring-book-design.md`](docs/superpowers/specs/2026-05-20-grid-coloring-book-design.md) is the design spec. Before making non-trivial changes, check it — especially:

- §3 module responsibilities (data + render layer is intentionally framework-agnostic),
- §6 tool set + the canonical 16-color palette and friendly-name table,
- §15 visual & UX direction (Montessori workbook aesthetic; the two-tone selection ring is the app's signature affordance and must remain consistent across active tool, active swatch, canvas hover cell, and the "Selected" indicator).

## Commands

```
npm install               # install deps
npm run dev               # Vite dev server (defaults to port 5173)
npm run build             # tsc --noEmit, then vite build → dist/
npm run preview           # serve the production build locally
```

There is no test runner wired up yet. Per spec §11, planned: `vitest` for the pure-model layer, `vitest + @testing-library/react` for components, `playwright` for one end-to-end smoke.

## Important gotcha: `tsc -b` will break the dev server

`tsconfig.json` sets `"noEmit": true` and the `build` script uses `tsc --noEmit && vite build` for a reason. **Never** invoke `tsc -b` or any `tsc` command without `--noEmit` in this project. It emits `.js` files alongside the `.tsx` sources, Vite's resolver then prefers the `.js`, and HMR silently serves stale modules — edits to `.tsx` files appear to have no effect. If you ever see "my edit didn't take effect" symptoms here, first check for shadow files with `find src -name '*.js'` and delete them.

## Architecture

### Layering (strict)

```
src/model/          framework-agnostic, pure data + algorithms
src/render/         framework-agnostic Canvas2D paint routines
src/hooks/          React-specific helpers
src/components/     React UI primitives (each has a paired .css)
src/routes/         the three route surfaces (Gallery, Editor, Print)
src/state/          in-browser store stub (will be replaced by src/api/)
src/styles/         design tokens + app-wide CSS
shared/             types compiled into both client and (future) server
```

`src/model/` and `src/render/` deliberately have **no React imports**. The paint routines (`paintEditor`, `paintPuzzle`) take a `CanvasRenderingContext2D` plus view dimensions — that lets the same code target the screen `<canvas>`, an `OffscreenCanvas` for PNG export, and (via a future `PdfDrawContext` adapter, see §5) a `pdf-lib` page. Keep this discipline when adding rendering features.

### The `.gcp` document

Defined once in [`shared/types.ts`](shared/types.ts) as `Document`. It's identical to the desktop app's on-disk schema:

```ts
type Document = {
  version: 1;
  title: string;
  cols: number;
  rows: number;
  palette: { name: string; rgb: string }[];
  cells: Record<`${number},${number}`, number>;   // sparse, palette index
};
```

Update helpers in [`src/model/document.ts`](src/model/document.ts) are pure and return new `Document` values — never mutate in place. The undo stack relies on referential change to detect updates.

### Undo grouping (per stroke)

A drag in the editor produces many cell mutations but should appear as **one** undo entry. The mechanism in [`src/routes/Editor.tsx`](src/routes/Editor.tsx):

- `useUndoStack` exposes both `set` (pushes onto the undo stack) and `replace` (mutates the top of the stack without pushing).
- A `strokeBoundaryRef` flag is flipped on `onStrokeStart` from `GridCanvas`.
- The first `onApply` of a stroke calls `set` and clears the flag; subsequent applies in the same stroke call `replace`.
- `onStrokeEnd` is a no-op for the undo stack but used by callers that care about commit boundaries (e.g., autosave debouncing).

When adding new edit operations (e.g., a multi-cell tool), follow the same pattern — start the stroke, accumulate changes, end the stroke.

### Routing + theming

Three routes only: `/` (Gallery), `/d/:id` (Editor), `/d/:id/print` (Print). The `id` is a synthetic string from the store. The store auto-creates a record if you navigate to an unknown id with edits — see `createDrawing` flow in `Editor.tsx`.

The theme attribute (`data-theme="dark"` on `<html>`) is **hydrated before the first React render** in [`src/main.tsx`](src/main.tsx). This avoids a light→dark flash. `useTheme` only runs inside ThemeToggle (currently only on the Gallery), so any global state coming from localStorage must be applied at boot, not in a hook.

### Touch + canvas

`touch-action: none` on the canvas suppresses browser pinch/scroll/long-press menu over the grid. Long-press = erase (300 ms threshold) is implemented manually in [`src/components/GridCanvas.tsx`](src/components/GridCanvas.tsx) — see `longPressRef`. Pinch-zoom of the surrounding page is intentionally NOT intercepted (§7).

### Design tokens

All colors, typography, motion, and shadows live in [`src/styles/tokens.css`](src/styles/tokens.css). Light and dark variants are co-located. Component CSS files reference tokens by name (`var(--paper)`, `var(--ink)`, etc.) — do not hard-code hex values in component CSS. The paper grain texture is an inline SVG noise filter in the same file.

Fonts are loaded from Google Fonts via `<link>` in [`index.html`](index.html). The display face is **Fraunces** (variable, with the SOFT axis turned up via `--fvar-soft`); body is **Atkinson Hyperlegible**; mono is **IBM Plex Mono**. Do not introduce other fonts without an explicit reason — the typography is part of the aesthetic identity per §15.

### Mock data

[`src/data/mockDrawings.ts`](src/data/mockDrawings.ts) seeds the gallery with six hand-pixeled drawings on first load. They hydrate into `localStorage` under `gcb:state:v1` and are then mutated by the user. Once the real backend exists, swap [`src/state/store.ts`](src/state/store.ts) for an API client of the same shape and the mocks vanish.
