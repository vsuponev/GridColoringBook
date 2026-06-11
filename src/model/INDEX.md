# src/model/

## Purpose
Framework-agnostic data and algorithms over `Document`. Pure functions with **no
React and no DOM** (the one exception is `imageImport`'s `fileToImageData` decode
helper). Mirrors the desktop app's model layer.

## Key abstractions
- **`document.ts`** — immutable `Document` update helpers: `emptyDocument`,
  `setCell`/`setCells`, `getCell`, `resize` (drops out-of-bounds cells), palette ops
  (`setPaletteColor`/`appendPaletteColor`/`removePaletteColor`), `floodFillChanges`
  (4-connected; returns a change list without mutating), `buildLegend` (printed-legend
  rows).
- **`coords.ts`** — `cellKey`/`parseCellKey` (`"col,row"`), `columnLabel`
  (Excel-style A..Z, AA..), `rowLabel`, `cellLabel`.
- **`palette.ts`** — `DEFAULT_PALETTE`, the canonical 16 colors. Array order **is**
  the on-disk palette-index contract.
- **`friendly-names.ts`** — `friendlyName(canonical)` → kid label (e.g. `aqua` →
  `"light blue"`, an intentional divergence from the desktop table).
- **`gcp.ts`** — `serialize`/`parse` for `.gcp` JSON; `parse` rejects `version !== 1`.
- **`imageImport.ts`** — `sampleImageToGrid`: linear-light summed-area-table
  downsample → OkLab nearest-palette quantize (+ optional Floyd–Steinberg dither).
  `deriveMatchingConstraints` computes the chroma weight / noise floor from palette
  geometry. `fileToImageData` is the only DOM-touching function.

## Concurrency model
Synchronous and pure; no shared state. `fileToImageData` is `async` (image decode).

## Resource lifecycle
No persistent resources. `fileToImageData` creates an object URL and revokes it in a
`finally`, and downscales to `maxSide` (2048) to bound SAT memory.

## Invariants & gotchas
- Every update function returns a **new** `Document` — never mutate. The undo stack
  detects changes by reference (`Object.is`), see [[app-shell]].
- `removePaletteColor` shifts every cell index above the removed one down by one;
  callers holding an `activeIdx` must clamp it.
- `imageImport` matching constants are derived from `DEFAULT_PALETTE` geometry, **not**
  tuned to images. Changing the palette requires re-deriving; the calibration tests
  fail loudly if constants drift (see [[testing]]).
- OkLab distance weights chroma by `CHROMA_WEIGHT` (= 4 for the canonical palette) so
  low-chroma JPEG noise resolves to neutrals, not navy/maroon/teal.

## Dependencies
- [[shared]] — `Document`, `CellMap`, `PaletteColor`.
