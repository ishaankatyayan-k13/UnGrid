import { TILE_COLS, TILE_ROWS } from '../config/constants';
import { SparseSheet, type CellRecord, type CellScalar } from './sparseSheet';

export interface SerializedCell {
  row: number;
  col: number;
  value: CellScalar;
  formula?: string;
  color?: string;
}

export interface SerializedWorkbook {
  version: 1;
  cells: SerializedCell[];
}

export function exportSheetToJson(sheet: SparseSheet): string {
  const cells: SerializedCell[] = [];
  for (const tile of sheet.getAllTiles()) {
    const baseR = tile.tr * TILE_ROWS;
    const baseC = tile.tc * TILE_COLS;
    for (const [localIndex, record] of tile.cells.entries()) {
      cells.push({
        row: baseR + Math.floor(localIndex / TILE_COLS),
        col: baseC + (localIndex % TILE_COLS),
        value: record.value,
        ...(record.formula ? { formula: record.formula } : {}),
        ...(record.color ? { color: record.color } : {})
      });
    }
  }
  cells.sort((a, b) => a.row - b.row || a.col - b.col);
  const payload: SerializedWorkbook = { version: 1, cells };
  return JSON.stringify(payload, null, 2);
}

export function importSheetFromJson(rawText: string): SparseSheet {
  const parsed = JSON.parse(rawText) as unknown;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    (parsed as SerializedWorkbook).version !== 1 ||
    !Array.isArray((parsed as SerializedWorkbook).cells)
  ) {
    throw new Error('Invalid Sheetless file format.');
  }
  const list = (parsed as SerializedWorkbook).cells;
  if (list.length > 1_000_000) {
    throw new Error('File exceeds the 1,000,000 cell safety limit.');
  }
  const sheet = new SparseSheet();
  for (const item of list) {
    if (
      !item ||
      !Number.isInteger(item.row) ||
      !Number.isInteger(item.col) ||
      !['string', 'number', 'boolean'].includes(typeof item.value)
    ) {
      throw new Error('Invalid cell entry in file.');
    }
    const rec: CellRecord = {
      value: item.value,
      ...(typeof item.formula === 'string' ? { formula: item.formula } : {}),
      ...(typeof item.color === 'string' ? { color: item.color } : {})
    };
    sheet.setCell(item.row, item.col, rec);
  }
  return sheet;
}

/** Prevents spreadsheet CSV formula injection while keeping real negative numbers intact. */
export function sanitizeCsvCell(record: CellRecord | undefined): string {
  if (!record) return '';
  if (typeof record.value === 'number') return String(record.value);
  if (typeof record.value === 'boolean') return record.value ? 'TRUE' : 'FALSE';
  const text = String(record.value);
  return /^[\s\uFEFF]*[=+@-]/.test(text) ? `'${text}` : text;
}

export function exportSheetToCsv(sheet: SparseSheet): string {
  const bounds = sheet.getDataBounds();
  if (!bounds) return '';
  const rowSpan = bounds.maxRow - bounds.minRow + 1;
  const colSpan = bounds.maxCol - bounds.minCol + 1;
  if (rowSpan * colSpan > 2_000_000) {
    throw new Error(
      `Bounding box (${rowSpan}×${colSpan}) is too large for dense CSV. Use compact JSON save instead.`
    );
  }

  const lines: string[] = [];
  for (let r = bounds.minRow; r <= bounds.maxRow; r++) {
    const cols: string[] = [];
    for (let c = bounds.minCol; c <= bounds.maxCol; c++) {
      const safe = sanitizeCsvCell(sheet.getCell(r, c));
      cols.push(`"${safe.replaceAll('"', '""')}"`);
    }
    lines.push(cols.join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}
