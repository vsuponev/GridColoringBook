# Conventions

Project-specific patterns and standards that go beyond standard TypeScript/React style.

## Development patterns
- **Strict layering** *(pattern)* — `src/model/` and `src/render/` contain **no React
  and no DOM** imports (the sole exception is `imageImport`'s `fileToImageData`). Put
  new pure logic there; keep React in `components/` and `routes/`. The data and render
  layers are intentionally portable to OffscreenCanvas / PDF / a future server.
- **Immutable `Document` updates** *(pattern)* — model helpers return new objects and
  never mutate. Undo and React change-detection both depend on referential change.
- **Canvas paint = pure functions** *(pattern)* — paint routines take a
  `CanvasRenderingContext2D` plus view dimensions, never read the DOM or CSS tokens
  themselves. Callers resolve tokens and own the DPR transform.
- **Per-stroke undo grouping** *(pattern)* — multi-cell edits use the
  `onStrokeStart` / `onApply` / `onStrokeEnd` lifecycle with `useUndoStack`'s
  `set` (start an entry) and `replace` (extend it). Follow this for any new tool.
- **Dialogs extend `Dialog`** *(pattern)* — the portal modal base provides Esc +
  backdrop close; build new modals on it rather than re-rolling portals.
- **Store writes go through `emit()`** *(pattern)* — that is the only path that
  persists to `localStorage` and notifies subscribers.

## Coding standards
- **Path aliases** *(style)* — import via `~/...` (src) and `shared/...`; declared in
  `tsconfig.json`, `vite.config.ts`, and `vitest.config.ts` (keep all three in sync).
- **`import type` for type-only imports** *(style)* — `verbatimModuleSyntax` and
  `isolatedModules` are on; a type imported as a value is a build error.
- **Friendly color names are derived, never stored** *(style)* — the `.gcp` `name` is
  the canonical token; `friendlyName()` maps it to the printed/legend label.

## Theming & typography
- **No in-app light/dark toggle** *(pattern)* — theming follows the OS
  `prefers-color-scheme` only, via media queries in `tokens.css`. There is no
  `data-theme` attribute.
- **All design values live in `tokens.css`** *(style)* — component CSS references them
  by `var()` name; never hard-code hex in a component stylesheet. Light/dark variants
  are co-located there.
- **Fonts** *(style)* — Fraunces (display), Atkinson Hyperlegible (body), IBM Plex
  Mono (mono), loaded via `<link>` in `index.html`. Don't add fonts without a reason —
  the typography is part of the product identity.
