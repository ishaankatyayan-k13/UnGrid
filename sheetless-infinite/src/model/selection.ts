import { TILE_COLS, TILE_ROWS } from '../config/constants';
import { formatCellCoord, colToLabel } from './coordinates';
import { SparseSheet, type CellRecord } from './sparseSheet';
import type { CellCoord } from './viewport';

export type SelectionArea =
  | { kind: 'range'; start: CellCoord; end: CellCoord }
  | { kind: 'rows'; startRow: number; endRow: number }
  | { kind: 'cols'; startCol: number; endCol: number };

export interface NormalizedRange {
  startRow: number;
  endRow: number;
  startCol: number;
  endCol: number;
}

export function normalizeCellRange(start: CellCoord, end: CellCoord): NormalizedRange {
  return {
    startRow: Math.min(start.row, end.row),
    endRow: Math.max(start.row, end.row),
    startCol: Math.min(start.col, end.col),
    endCol: Math.max(start.col, end.col)
  };
}

export function isCellInArea(row: number, col: number, area: SelectionArea): boolean {
  if (area.kind === 'rows') {
    const lo = Math.min(area.startRow, area.endRow);
    const hi = Math.max(area.startRow, area.endRow);
    return row >= lo && row <= hi;
  }
  if (area.kind === 'cols') {
    const lo = Math.min(area.startCol, area.endCol);
    const hi = Math.max(area.startCol, area.endCol);
    return col >= lo && col <= hi;
  }
  const n = normalizeCellRange(area.start, area.end);
  return row >= n.startRow && row <= n.endRow && col >= n.startCol && col <= n.endCol;
}

export function isCellSelected(row: number, col: number, areas: SelectionArea[]): boolean {
  for (let i = 0; i < areas.length; i++) {
    if (isCellInArea(row, col, areas[i])) return true;
  }
  return false;
}

export function isRowHeaderHighlighted(row: number, areas: SelectionArea[]): boolean {
  for (const area of areas) {
    if (area.kind === 'rows') {
      const lo = Math.min(area.startRow, area.endRow);
      const hi = Math.max(area.startRow, area.endRow);
      if (row >= lo && row <= hi) return true;
    } else if (area.kind === 'range') {
      const lo = Math.min(area.start.row, area.end.row);
      const hi = Math.max(area.start.row, area.end.row);
      if (row >= lo && row <= hi) return true;
    }
  }
  return false;
}

export function isColHeaderHighlighted(col: number, areas: SelectionArea[]): boolean {
  for (const area of areas) {
    if (area.kind === 'cols') {
      const lo = Math.min(area.startCol, area.endCol);
      const hi = Math.max(area.startCol, area.endCol);
      if (col >= lo && col <= hi) return true;
    } else if (area.kind === 'range') {
      const lo = Math.min(area.start.col, area.end.col);
      const hi = Math.max(area.start.col, area.end.col);
      if (col >= lo && col <= hi) return true;
    }
  }
  return false;
}

export function formatSelectionLabel(activeCell: CellCoord, areas: SelectionArea[]): string {
  if (areas.length > 1) {
    return `${formatCellCoord(activeCell.row, activeCell.col)} (${areas.length} areas)`;
  }
  const primary = areas[0];
  if (!primary) return formatCellCoord(activeCell.row, activeCell.col);
  if (primary.kind === 'rows') {
    const lo = Math.min(primary.startRow, primary.endRow);
    const hi = Math.max(primary.startRow, primary.endRow);
    return lo === hi ? `Row ${lo}` : `Rows ${lo}:${hi}`;
  }
  if (primary.kind === 'cols') {
    const lo = Math.min(primary.startCol, primary.endCol);
    const hi = Math.max(primary.startCol, primary.endCol);
    return lo === hi ? `Col ${colToLabel(lo)}` : `Cols ${colToLabel(lo)}:${colToLabel(hi)}`;
  }
  const n = normalizeCellRange(primary.start, primary.end);
  if (n.startRow === n.endRow && n.startCol === n.endCol) {
    return formatCellCoord(n.startRow, n.startCol);
  }
  return `${formatCellCoord(n.startRow, n.startCol)}:${formatCellCoord(n.endRow, n.endCol)}`;
}

/**
 * Estimates total cell slots in selection. Whole-row/whole-col selections return Infinity.
 */
export function getSelectionSlotCount(areas: SelectionArea[]): number {
  let total = 0;
  for (const area of areas) {
    if (area.kind === 'rows' || area.kind === 'cols') return Infinity;
    const n = normalizeCellRange(area.start, area.end);
    total += (n.endRow - n.startRow + 1) * (n.endCol - n.startCol + 1);
  }
  return total;
}

/**
 * Collects ONLY non-empty cells inside the selection in O(non-empty tiles).
 * Safe even when whole infinite rows or columns are selected!
 */
export function collectSelectedNonEmptyCells(
  sheet: SparseSheet,
  areas: SelectionArea[]
): { row: number; col: number; record: CellRecord }[] {
  const seen = new Set<string>();
  const results: { row: number; col: number; record: CellRecord }[] = [];

  for (const tile of sheet.getAllTiles()) {
    // Quick tile-level rejection check against all selection areas
    const tileMinR = tile.tr * TILE_ROWS;
    const tileMaxR = tileMinR + TILE_ROWS - 1;
    const tileMinC = tile.tc * TILE_COLS;
    const tileMaxC = tileMinC + TILE_COLS - 1;

    const intersectsAny = areas.some(area => {
      if (area.kind === 'rows') {
        const lo = Math.min(area.startRow, area.endRow);
        const hi = Math.max(area.startRow, area.endRow);
        return tileMaxR >= lo && tileMinR <= hi;
      }
      if (area.kind === 'cols') {
        const lo = Math.min(area.startCol, area.endCol);
        const hi = Math.max(area.startCol, area.endCol);
        return tileMaxC >= lo && tileMinC <= hi;
      }
      const n = normalizeCellRange(area.start, area.end);
      return (
        tileMaxR >= n.startRow &&
        tileMinR <= n.endRow &&
        tileMaxC >= n.startCol &&
        tileMinC <= n.endCol
      );
    });

    if (!intersectsAny) continue;

    for (const [localIndex, record] of tile.cells.entries()) {
      const r = tileMinR + Math.floor(localIndex / TILE_COLS);
      const c = tileMinC + (localIndex % TILE_COLS);
      if (!isCellSelected(r, c, areas)) continue;
      const key = `${r},${c}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({ row: r, col: c, record });
    }
  }

  return results;
}
