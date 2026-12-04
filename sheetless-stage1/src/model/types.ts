export type CellRawValue = string | number | boolean | null;

export interface CellAddress {
  row: number;
  col: number;
}

export interface CellRange {
  start: CellAddress;
  end: CellAddress;
}

export interface SheetData {
  id: string;
  name: string;
  rowCount: number;
  colCount: number;
  /** Sparse cell inputs keyed by "row:col". Formulas start with "=". */
  cells: Record<string, CellRawValue>;
  colWidths: Record<number, number>;
  rowHeights: Record<number, number>;
  hiddenCols: number[];
  hiddenRows: number[];
  freezeRows: number;
  freezeCols: number;
}

export interface WorkbookSnapshot {
  sheets: SheetData[];
  activeSheetId: string;
}

export interface ClipboardData {
  rows: { raw: CellRawValue; display: string; evaluated: CellRawValue }[][];
  isCut: boolean;
  sourceSheetId: string;
  sourceRange: CellRange;
}

export interface EvaluatedCell {
  raw: CellRawValue;
  evaluated: CellRawValue;
  display: string;
  isError: boolean;
  isFormula: boolean;
}
