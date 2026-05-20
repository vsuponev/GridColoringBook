import type { Document } from 'shared/types';
import { emptyDocument } from '~/model/document';

/**
 * Sample drawings for the gallery + offline preview. Each is a hand-pixeled
 * shape that demonstrates the coordinate-puzzle aesthetic.
 */

function paint(doc: Document, plots: Array<[string, Array<[number, number]>]>): Document {
  const cells = { ...doc.cells };
  const paletteIdx = (name: string) =>
    doc.palette.findIndex(c => c.name === name);
  for (const [name, points] of plots) {
    const idx = paletteIdx(name);
    if (idx < 0) continue;
    for (const [c, r] of points) {
      cells[`${c},${r}`] = idx;
    }
  }
  return { ...doc, cells };
}

function FISH(): Document {
  let d = emptyDocument(14, 12, 'Fish');
  d = paint(d, [
    // body outline (navy)
    ['navy', [
      [2,4],[3,3],[4,3],[5,3],[6,3],[7,3],[8,3],
      [9,4],[10,5],[11,6],
      [10,7],[9,8],
      [8,8],[7,8],[6,8],[5,8],[4,8],[3,8],
      [2,7],
      // tail
      [12,3],[12,4],[12,5],[12,6],[12,7],[12,8],
      [11,4],[11,7],
    ]],
    // body fill (aqua)
    ['aqua', [
      [3,4],[4,4],[5,4],[6,4],[7,4],[8,4],[9,5],[10,6],
      [3,5],[4,5],[5,5],[6,5],[7,5],[8,5],[9,6],
      [3,6],[4,6],[5,6],[6,6],[7,6],[8,6],[9,7],
      [3,7],[4,7],[5,7],[6,7],[7,7],[8,7],
    ]],
    // eye
    ['black', [[4,5]]],
    ['white', [[5,5]]],
    // bubbles
    ['silver', [[2,2],[1,3]]],
  ]);
  return d;
}

function HOUSE(): Document {
  let d = emptyDocument(13, 12, 'Little House');
  d = paint(d, [
    // roof (maroon)
    ['maroon', [
      [6,1],
      [5,2],[6,2],[7,2],
      [4,3],[5,3],[6,3],[7,3],[8,3],
      [3,4],[4,4],[5,4],[6,4],[7,4],[8,4],[9,4],
    ]],
    // walls (silver)
    ['silver', [
      [3,5],[4,5],[5,5],[6,5],[7,5],[8,5],[9,5],
      [3,6],[4,6],[5,6],[6,6],[7,6],[8,6],[9,6],
      [3,7],[4,7],[5,7],[6,7],[7,7],[8,7],[9,7],
      [3,8],[4,8],[5,8],[6,8],[7,8],[8,8],[9,8],
      [3,9],[4,9],[5,9],[6,9],[7,9],[8,9],[9,9],
    ]],
    // door (olive)
    ['olive', [[6,7],[6,8],[6,9]]],
    // windows (yellow)
    ['yellow', [[4,6],[8,6]]],
    // grass (green)
    ['green', [
      [0,10],[1,10],[2,10],[3,10],[4,10],[5,10],[6,10],[7,10],[8,10],[9,10],[10,10],[11,10],[12,10],
    ]],
  ]);
  return d;
}

function RAINBOW(): Document {
  let d = emptyDocument(14, 9, 'Rainbow');
  const arcs: Array<[string, number]> = [
    ['red', 1], ['olive', 2], ['yellow', 3], ['green', 4], ['aqua', 5], ['blue', 6], ['purple', 7],
  ];
  for (const [color, r] of arcs) {
    const pts: Array<[number, number]> = [];
    for (let c = r; c < 14 - r; c++) pts.push([c, r]);
    pts.push([r, r], [13 - r, r]);
    if (r < 7) {
      pts.push([r - 1, r + 1], [14 - r, r + 1]);
    }
    d = paint(d, [[color, pts]]);
  }
  return d;
}

function HEART(): Document {
  let d = emptyDocument(11, 11, 'Heart');
  d = paint(d, [
    ['red', [
      [2,2],[3,2],         [7,2],[8,2],
      [1,3],[2,3],[3,3],[4,3],   [6,3],[7,3],[8,3],[9,3],
      [1,4],[2,4],[3,4],[4,4],[5,4],[6,4],[7,4],[8,4],[9,4],
      [2,5],[3,5],[4,5],[5,5],[6,5],[7,5],[8,5],
      [3,6],[4,6],[5,6],[6,6],[7,6],
      [4,7],[5,7],[6,7],
      [5,8],
    ]],
  ]);
  return d;
}

function PUMPKIN(): Document {
  let d = emptyDocument(11, 10, 'Pumpkin');
  d = paint(d, [
    // stem
    ['green', [[5,1],[5,2]]],
    // body (red used for orange substitute)
    ['red', [
      [2,3],[3,3],[4,3],[5,3],[6,3],[7,3],[8,3],
      [1,4],[2,4],[3,4],[4,4],[5,4],[6,4],[7,4],[8,4],[9,4],
      [1,5],[2,5],[3,5],[4,5],[5,5],[6,5],[7,5],[8,5],[9,5],
      [1,6],[2,6],[3,6],[4,6],[5,6],[6,6],[7,6],[8,6],[9,6],
      [2,7],[3,7],[4,7],[5,7],[6,7],[7,7],[8,7],
    ]],
    // eyes/mouth (black)
    ['black', [[3,5],[7,5],[3,6],[4,6],[5,6],[6,6],[7,6]]],
  ]);
  return d;
}

function STAR(): Document {
  let d = emptyDocument(11, 11, 'Star');
  d = paint(d, [
    ['yellow', [
      [5,1],
      [5,2],
      [4,3],[5,3],[6,3],
      [0,4],[1,4],[2,4],[3,4],[4,4],[5,4],[6,4],[7,4],[8,4],[9,4],[10,4],
      [1,5],[2,5],[3,5],[4,5],[5,5],[6,5],[7,5],[8,5],[9,5],
      [2,6],[3,6],[4,6],[5,6],[6,6],[7,6],[8,6],
      [3,7],[4,7],[5,7],[6,7],[7,7],
      [2,8],[3,8],[5,8],[7,8],[8,8],
      [1,9],[2,9],[8,9],[9,9],
    ]],
  ]);
  return d;
}

export type StoredDrawing = { id: string; doc: Document; updatedAt: number };

export const MOCK_DRAWINGS: StoredDrawing[] = [
  { id: 'fish',     doc: FISH(),     updatedAt: Date.now() - 1000 * 60 * 60 * 2 },
  { id: 'house',    doc: HOUSE(),    updatedAt: Date.now() - 1000 * 60 * 60 * 26 },
  { id: 'rainbow',  doc: RAINBOW(),  updatedAt: Date.now() - 1000 * 60 * 60 * 24 * 6 },
  { id: 'heart',    doc: HEART(),    updatedAt: Date.now() - 1000 * 60 * 60 * 24 * 14 },
  { id: 'pumpkin',  doc: PUMPKIN(),  updatedAt: Date.now() - 1000 * 60 * 60 * 24 * 40 },
  { id: 'star',     doc: STAR(),     updatedAt: Date.now() - 1000 * 60 * 60 * 24 * 60 },
];
