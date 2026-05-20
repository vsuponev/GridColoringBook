import type { PaletteColor } from 'shared/types';

/**
 * Canonical 16-color palette. Stored `name` is the canonical token;
 * the friendly label (e.g. "dark red" for maroon) is derived in
 * friendly-names.ts so the on-disk format and printed legend stay in
 * lockstep with the desktop app.
 */
export const DEFAULT_PALETTE: PaletteColor[] = [
  { name: 'black',   rgb: '#000000' },
  { name: 'white',   rgb: '#ffffff' },
  { name: 'gray',    rgb: '#808080' },
  { name: 'silver',  rgb: '#c0c0c0' },
  { name: 'maroon',  rgb: '#800000' },
  { name: 'red',     rgb: '#ff0000' },
  { name: 'olive',   rgb: '#808000' },
  { name: 'yellow',  rgb: '#ffff00' },
  { name: 'green',   rgb: '#008000' },
  { name: 'lime',    rgb: '#00ff00' },
  { name: 'teal',    rgb: '#008080' },
  { name: 'aqua',    rgb: '#00ffff' },
  { name: 'navy',    rgb: '#000080' },
  { name: 'blue',    rgb: '#0000ff' },
  { name: 'purple',  rgb: '#800080' },
  { name: 'fuchsia', rgb: '#ff00ff' },
];
