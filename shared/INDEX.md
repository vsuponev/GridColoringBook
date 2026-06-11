# shared/

## Purpose
The canonical `.gcp` document schema, defined once and shared verbatim with the
desktop Qt app so files round-trip losslessly. It lives as its own module because
both the client and the Bun server compile against this single definition.

## Key abstractions
- **`Document`** — the `.gcp` file shape: `version` (literal `1`), `title`, `cols`,
  `rows`, `palette[]`, and `cells`.
- **`CellMap`** — sparse `Record<"col,row", paletteIndex>`. An absent key means the
  cell is unpainted.
- **`PaletteColor`** — `{ name, rgb }`. `name` is the stored legend token; `rgb` is
  lowercase `"#rrggbb"`.
- **`DrawingMeta`** — gallery list metadata (`id`, `title`, `updatedAt`, `cols`,
  `rows`). What `GET /api/drawings` returns (no payload).
- **`StoredDrawing`** — a full stored drawing: `{ id, doc, updatedAt }`. What
  `GET /api/drawings/:id` returns and what the server stores per row.

## Concurrency model
None — pure type declarations, no runtime.

## Resource lifecycle
Trivial — types only.

## Invariants & gotchas
- `cells` keys are 0-indexed `"col,row"` strings; the value indexes into `palette[]`.
  A value with no matching palette entry renders nothing.
- The kid-friendly label is **derived** at display time (see [[model]] `friendly-names`),
  never stored — `name` holds the canonical token.
- `version` must be the literal `1`; `gcp.parse` rejects anything else.

## Dependencies
None.
