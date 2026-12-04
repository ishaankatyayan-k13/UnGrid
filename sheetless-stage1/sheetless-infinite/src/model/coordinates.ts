/**
 * Maps any integer column index to an unambiguous Excel-like label:
 *   0 -> "A", 1 -> "B", ..., 25 -> "Z", 26 -> "AA"
 *  -1 -> "-A", -2 -> "-B", ..., -26 -> "-Z", -27 -> "-AA"
 */
export function colToLabel(col: number): string {
  if (!Number.isInteger(col)) {
    throw new Error(`Column index must be an integer, got ${col}`);
  }
  const negative = col < 0;
  let n = negative ? -col - 1 : col;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  }
  return negative ? `-${out}` : out;
}

/** Inverse of colToLabel: "-A" -> -1, "A" -> 0, "AA" -> 26, "-AA" -> -27. */
export function labelToCol(label: string): number {
  const trimmed = label.trim().toUpperCase();
  const m = /^(-?)([A-Z]+)$/.exec(trimmed);
  if (!m) throw new Error(`Invalid column label: "${label}"`);
  const negative = m[1] === '-';
  const letters = m[2];
  let n = 0;
  for (let i = 0; i < letters.length; i++) {
    n = n * 26 + (letters.charCodeAt(i) - 64);
  }
  const zeroBased = n - 1;
  return negative ? -(zeroBased + 1) : zeroBased;
}

export function formatCellCoord(row: number, col: number): string {
  return `${colToLabel(col)}${row}`;
}
