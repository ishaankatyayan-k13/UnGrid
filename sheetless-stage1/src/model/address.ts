import type { CellAddress, CellRange } from './types';

export const cellKey = (row: number, col: number): string => `${row}:${col}`;

export function parseCellKey(key: string): CellAddress {
  const [r, c] = key.split(':').map(Number);
  return { row: r, col: c };
}

export function colIndexToLetter(index: number): string {
  let n = index;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

export function letterToColIndex(letters: string): number {
  const upper = letters.toUpperCase();
  let result = 0;
  for (let i = 0; i < upper.length; i++) {
    result = result * 26 + (upper.charCodeAt(i) - 64);
  }
  return result - 1;
}

export function formatAddress(addr: CellAddress): string {
  return `${colIndexToLetter(addr.col)}${addr.row + 1}`;
}

export function formatRange(range: CellRange): string {
  const norm = normalizeRange(range);
  if (norm.start.row === norm.end.row && norm.start.col === norm.end.col) {
    return formatAddress(norm.start);
  }
  return `${formatAddress(norm.start)}:${formatAddress(norm.end)}`;
}

export function normalizeRange(range: CellRange): CellRange {
  return {
    start: {
      row: Math.min(range.start.row, range.end.row),
      col: Math.min(range.start.col, range.end.col)
    },
    end: {
      row: Math.max(range.start.row, range.end.row),
      col: Math.max(range.start.col, range.end.col)
    }
  };
}

export function parseA1Address(ref: string): CellAddress | null {
  const m = /^\$?([A-Za-z]{1,3})\$?([1-9]\d*)$/.exec(ref.trim());
  if (!m) return null;
  return {
    col: letterToColIndex(m[1]),
    row: Number(m[2]) - 1
  };
}

/**
 * Excel F4 shortcut: cycles reference at cursor through A1 -> $A$1 -> A$1 -> $A1 -> A1.
 * Avoids modifying text inside string literals or function names.
 */
export function toggleReferenceAtCursor(
  formula: string,
  cursorPos: number
): { formula: string; nextStart: number; nextEnd: number } | null {
  if (!formula.startsWith('=')) return null;
  const regex = /(\$?)([A-Za-z]{1,3})(\$?)([1-9]\d*)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(formula)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    // Ensure not preceded by an identifier character (like LOG10) and not followed by '('
    const prevChar = start > 0 ? formula[start - 1] : '';
    const nextChar = end < formula.length ? formula[end] : '';
    if (/[A-Za-z0-9_.]/.test(prevChar) || nextChar === '(' || /[A-Za-z0-9_]/.test(nextChar)) {
      continue;
    }
    if (cursorPos >= start && cursorPos <= end) {
      const [, colAbs, colLetters, rowAbs, rowNum] = match;
      let next: string;
      if (!colAbs && !rowAbs) next = `$${colLetters}$${rowNum}`;
      else if (colAbs && rowAbs) next = `${colLetters}$${rowNum}`;
      else if (!colAbs && rowAbs) next = `$${colLetters}${rowNum}`;
      else next = `${colLetters}${rowNum}`;

      return {
        formula: formula.slice(0, start) + next + formula.slice(end),
        nextStart: start,
        nextEnd: start + next.length
      };
    }
  }
  return null;
}

/**
 * Shifts relative A1 references in a formula by (dRow, dCol), respecting $ anchors
 * and preserving string literals. If a shifted reference goes below A1, returns #REF!.
 */
export function shiftFormulaReferences(
  formula: string,
  dRow: number,
  dCol: number
): string {
  if (!formula.startsWith('=') || (dRow === 0 && dCol === 0)) return formula;
  let out = '';
  let i = 0;
  let inQuotes = false;

  while (i < formula.length) {
    const ch = formula[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      out += ch;
      i++;
      continue;
    }
    if (inQuotes) {
      out += ch;
      i++;
      continue;
    }
    const rest = formula.slice(i);
    const m = /^(\$?)([A-Za-z]{1,3})(\$?)([1-9]\d*)(?![A-Za-z0-9_(])/.exec(rest);
    const prevChar = i > 0 ? formula[i - 1] : '';
    if (m && !/[A-Za-z0-9_.]/.test(prevChar)) {
      const [, colAbs, colLetters, rowAbs, rowNumStr] = m;
      const col = letterToColIndex(colLetters) + (colAbs ? 0 : dCol);
      const row = Number(rowNumStr) - 1 + (rowAbs ? 0 : dRow);
      if (col < 0 || row < 0) {
        out += '#REF!';
      } else {
        out += `${colAbs}${colIndexToLetter(col)}${rowAbs}${row + 1}`;
      }
      i += m[0].length;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}
