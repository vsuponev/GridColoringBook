// Canonical document shape. Identical to the desktop .gcp schema.

export type PaletteColor = {
  /** stored name; used as legend label */
  name: string;
  /** "#rrggbb" lowercase hex */
  rgb: string;
};

/** key: "col,row" (0-indexed); value: palette index */
export type CellMap = Record<string, number>;

export type Document = {
  version: 1;
  title: string;
  cols: number;
  rows: number;
  palette: PaletteColor[];
  cells: CellMap;
};

export type DrawingMeta = {
  id: string;
  title: string;
  updatedAt: number;
  cols: number;
  rows: number;
};

/** A full stored drawing: the canonical document plus server metadata. */
export type StoredDrawing = {
  id: string;
  doc: Document;
  updatedAt: number;
};
