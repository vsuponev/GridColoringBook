// Excel-style column labels: A..Z, AA..AZ, BA.., …

export function columnLabel(idx: number): string {
  let n = idx;
  let s = '';
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

export function rowLabel(idx: number): string {
  return String(idx + 1);
}

export function cellLabel(col: number, row: number): string {
  return columnLabel(col) + rowLabel(row);
}

export function cellKey(col: number, row: number): string {
  return `${col},${row}`;
}

export function parseCellKey(key: string): { col: number; row: number } {
  const [c, r] = key.split(',').map(Number);
  return { col: c, row: r };
}
