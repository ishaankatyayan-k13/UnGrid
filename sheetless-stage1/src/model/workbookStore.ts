import { FormulaEngine } from '../engine/formulaEngine';
import type {
  CellAddress,
  CellRange,
  CellRawValue,
  ClipboardData,
  EvaluatedCell,
  SheetData,
  WorkbookSnapshot
} from './types';
import {
  cellKey,
  normalizeRange,
  parseCellKey,
  shiftFormulaReferences
} from './address';

export const DEFAULT_ROWS = 100_000;
export const DEFAULT_COLS = 52;
export const DEFAULT_COL_WIDTH = 112;
export const DEFAULT_ROW_HEIGHT = 28;

export function parseUserInput(raw: string): CellRawValue {
  if (raw === '') return null;
  if (raw.startsWith('=')) return raw;
  if (raw.startsWith("'")) return raw; // preserve explicit text prefix
  const upper = raw.trim().toUpperCase();
  if (upper === 'TRUE') return true;
  if (upper === 'FALSE') return false;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw.trim())) {
    const n = Number(raw.trim());
    if (Number.isFinite(n)) return n;
  }
  return raw;
}

function makeSheet(
  id: string,
  name: string,
  cells: Record<string, CellRawValue> = {}
): SheetData {
  return {
    id,
    name,
    rowCount: DEFAULT_ROWS,
    colCount: DEFAULT_COLS,
    cells,
    colWidths: {},
    rowHeights: {},
    hiddenCols: [],
    hiddenRows: [],
    freezeRows: 1,
    freezeCols: 0
  };
}

export function createStarterWorkbook(): WorkbookSnapshot {
  const salesCells: Record<string, CellRawValue> = {
    '0:0': 'Order ID',
    '0:1': 'Customer',
    '0:2': 'Region',
    '0:3': 'Units',
    '0:4': 'Unit Price',
    '0:5': 'Total',
    '0:6': 'Tax (10%)',
    '1:0': 'SO-101', '1:1': 'Olive Market', '1:2': 'North', '1:3': 4, '1:4': 12.5, '1:5': '=D2*E2', '1:6': '=F2*$H$2',
    '2:0': 'SO-102', '2:1': 'Cedar Goods', '2:2': 'West', '2:3': 6, '2:4': 18, '2:5': '=D3*E3', '2:6': '=F3*$H$2',
    '3:0': 'SO-103', '3:1': 'Juniper Shop', '3:2': 'East', '3:3': 3, '3:4': 24, '3:5': '=D4*E4', '3:6': '=F4*$H$2',
    '4:0': 'SO-104', '4:1': 'Olive Market', '4:2': 'North', '4:3': 5, '4:4': 15, '4:5': '=D5*E5', '4:6': '=F5*$H$2',
    '5:0': 'SO-105', '5:1': 'Alder Supply', '5:2': 'North', '5:3': 8, '5:4': 16, '5:5': '=D6*E6', '5:6': '=F6*$H$2',
    '0:7': 'Tax Rate',
    '1:7': 0.1
  };

  const summaryCells: Record<string, CellRawValue> = {
    '0:0': 'Region',
    '0:1': 'Total Sales',
    '0:2': 'Order Count',
    '1:0': 'North', '1:1': '=SUMIF(Sales!C2:C6,A2,Sales!F2:F6)', '1:2': '=COUNTIF(Sales!C2:C6,A2)',
    '2:0': 'West', '2:1': '=SUMIF(Sales!C2:C6,A3,Sales!F2:F6)', '2:2': '=COUNTIF(Sales!C2:C6,A3)',
    '3:0': 'East', '3:1': '=SUMIF(Sales!C2:C6,A4,Sales!F2:F6)', '3:2': '=COUNTIF(Sales!C2:C6,A4)',
    '4:0': 'Grand Total', '4:1': '=SUM(B2:B4)', '4:2': '=SUM(C2:C4)'
  };

  return {
    sheets: [
      makeSheet('sheet-1', 'Sales', salesCells),
      makeSheet('sheet-2', 'Summary', summaryCells)
    ],
    activeSheetId: 'sheet-1'
  };
}

function cloneSnapshot(s: WorkbookSnapshot): WorkbookSnapshot {
  return structuredClone(s);
}

export interface FindOptions {
  matchCase?: boolean;
  entireCell?: boolean;
  searchFormulas?: boolean;
  allSheets?: boolean;
}

export interface SearchHit {
  sheetId: string;
  sheetName: string;
  row: number;
  col: number;
  display: string;
  raw: string;
}

export class WorkbookStore {
  private snapshot: WorkbookSnapshot;
  private undoStack: WorkbookSnapshot[] = [];
  private redoStack: WorkbookSnapshot[] = [];
  private engine: FormulaEngine;
  private clipboard: ClipboardData | null = null;
  private listeners = new Set<() => void>();

  constructor(initial?: WorkbookSnapshot) {
    this.snapshot = cloneSnapshot(initial ?? createStarterWorkbook());
    this.engine = new FormulaEngine(this.snapshot);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  getSnapshot(): WorkbookSnapshot {
    return this.snapshot;
  }

  getActiveSheet(): SheetData {
    return (
      this.snapshot.sheets.find(s => s.id === this.snapshot.activeSheetId) ??
      this.snapshot.sheets[0]
    );
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  getClipboard(): ClipboardData | null {
    return this.clipboard;
  }

  getCell(row: number, col: number, sheetId?: string): EvaluatedCell {
    const sheet = sheetId
      ? this.snapshot.sheets.find(s => s.id === sheetId) ?? this.getActiveSheet()
      : this.getActiveSheet();
    const raw = sheet.cells[cellKey(row, col)] ?? null;
    return this.engine.evaluateCell(sheet.name, row, col, raw);
  }

  private pushUndo(): void {
    this.undoStack.push(cloneSnapshot(this.snapshot));
    this.redoStack.length = 0;
  }

  undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.redoStack.push(cloneSnapshot(this.snapshot));
    this.snapshot = prev;
    this.engine.loadSnapshot(this.snapshot);
    this.emit();
    return true;
  }

  redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(cloneSnapshot(this.snapshot));
    this.snapshot = next;
    this.engine.loadSnapshot(this.snapshot);
    this.emit();
    return true;
  }

  setCellInput(row: number, col: number, input: string): void {
    const sheet = this.getActiveSheet();
    const parsed = parseUserInput(input);
    const key = cellKey(row, col);
    const prev = sheet.cells[key] ?? null;
    if (parsed === prev) return;

    this.pushUndo();
    const nextCells = { ...sheet.cells };
    if (parsed === null) delete nextCells[key];
    else nextCells[key] = parsed;

    this.snapshot = {
      ...this.snapshot,
      sheets: this.snapshot.sheets.map(s =>
        s.id === sheet.id ? { ...s, cells: nextCells } : s
      )
    };
    this.engine.setCell(sheet.name, row, col, parsed);
    this.emit();
  }

  setCellsBatch(updates: { row: number; col: number; raw: CellRawValue }[]): void {
    if (!updates.length) return;
    const sheet = this.getActiveSheet();
    this.pushUndo();
    const nextCells = { ...sheet.cells };
    for (const u of updates) {
      const k = cellKey(u.row, u.col);
      if (u.raw === null || u.raw === '') delete nextCells[k];
      else nextCells[k] = u.raw;
    }
    this.snapshot = {
      ...this.snapshot,
      sheets: this.snapshot.sheets.map(s =>
        s.id === sheet.id ? { ...s, cells: nextCells } : s
      )
    };
    this.engine.setCellsBatch(sheet.name, updates);
    this.emit();
  }

  clearRange(range: CellRange): void {
    const norm = normalizeRange(range);
    const sheet = this.getActiveSheet();
    const updates: { row: number; col: number; raw: CellRawValue }[] = [];
    for (const key of Object.keys(sheet.cells)) {
      const { row, col } = parseCellKey(key);
      if (
        row >= norm.start.row &&
        row <= norm.end.row &&
        col >= norm.start.col &&
        col <= norm.end.col
      ) {
        updates.push({ row, col, raw: null });
      }
    }
    if (updates.length) this.setCellsBatch(updates);
  }

  dragFill(source: CellRange, target: CellRange): void {
    const src = normalizeRange(source);
    const dst = normalizeRange(target);
    const sheet = this.getActiveSheet();
    const srcRows = src.end.row - src.start.row + 1;
    const srcCols = src.end.col - src.start.col + 1;
    const updates: { row: number; col: number; raw: CellRawValue }[] = [];

    for (let r = dst.start.row; r <= dst.end.row; r++) {
      for (let c = dst.start.col; c <= dst.end.col; c++) {
        if (
          r >= src.start.row &&
          r <= src.end.row &&
          c >= src.start.col &&
          c <= src.end.col
        ) {
          continue;
        }
        const relR = ((r - src.start.row) % srcRows + srcRows) % srcRows;
        const relC = ((c - src.start.col) % srcCols + srcCols) % srcCols;
        const srcRow = src.start.row + relR;
        const srcCol = src.start.col + relC;
        const raw = sheet.cells[cellKey(srcRow, srcCol)] ?? null;

        let nextRaw: CellRawValue = raw;
        if (typeof raw === 'string' && raw.startsWith('=')) {
          nextRaw = shiftFormulaReferences(raw, r - srcRow, c - srcCol);
        } else if (typeof raw === 'number') {
          // If dragging vertically with 2+ numeric rows in that column, extend arithmetic step
          if (srcRows >= 2 && (r < src.start.row || r > src.end.row)) {
            const first = sheet.cells[cellKey(src.start.row, srcCol)];
            const second = sheet.cells[cellKey(src.start.row + 1, srcCol)];
            if (typeof first === 'number' && typeof second === 'number') {
              const step = second - first;
              nextRaw = first + (r - src.start.row) * step;
            }
          } else if (srcCols >= 2 && (c < src.start.col || c > src.end.col)) {
            const first = sheet.cells[cellKey(srcRow, src.start.col)];
            const second = sheet.cells[cellKey(srcRow, src.start.col + 1)];
            if (typeof first === 'number' && typeof second === 'number') {
              const step = second - first;
              nextRaw = first + (c - src.start.col) * step;
            }
          }
        }
        updates.push({ row: r, col: c, raw: nextRaw });
      }
    }
    this.setCellsBatch(updates);
  }

  copyRange(range: CellRange, isCut = false): string {
    const norm = normalizeRange(range);
    const sheet = this.getActiveSheet();
    const rows: ClipboardData['rows'] = [];
    const tsvLines: string[] = [];

    for (let r = norm.start.row; r <= norm.end.row; r++) {
      const rowData: ClipboardData['rows'][number] = [];
      const tsvCols: string[] = [];
      for (let c = norm.start.col; c <= norm.end.col; c++) {
        const evalCell = this.getCell(r, c, sheet.id);
        rowData.push({
          raw: evalCell.raw,
          display: evalCell.display,
          evaluated: evalCell.evaluated
        });
        tsvCols.push(evalCell.display);
      }
      rows.push(rowData);
      tsvLines.push(tsvCols.join('\t'));
    }

    this.clipboard = {
      rows,
      isCut,
      sourceSheetId: sheet.id,
      sourceRange: norm
    };
    this.emit();
    return tsvLines.join('\n');
  }

  pasteAt(
    target: CellAddress,
    options: { valuesOnly?: boolean; externalText?: string } = {}
  ): CellRange | null {
    const sheet = this.getActiveSheet();
    const { valuesOnly = false, externalText } = options;

    // External clipboard TSV (e.g. copied from Microsoft Excel)
    if (externalText !== undefined && !this.clipboardMatchesExternal(externalText)) {
      const lines = externalText.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
      const grid = lines.map(l => l.split('\t'));
      const updates: { row: number; col: number; raw: CellRawValue }[] = [];
      for (let i = 0; i < grid.length; i++) {
        for (let j = 0; j < grid[i].length; j++) {
          const r = target.row + i;
          const c = target.col + j;
          if (r < sheet.rowCount && c < sheet.colCount) {
            updates.push({ row: r, col: c, raw: parseUserInput(grid[i][j]) });
          }
        }
      }
      this.setCellsBatch(updates);
      return {
        start: target,
        end: {
          row: Math.min(sheet.rowCount - 1, target.row + grid.length - 1),
          col: Math.min(sheet.colCount - 1, target.col + Math.max(...grid.map(g => g.length)) - 1)
        }
      };
    }

    if (!this.clipboard) return null;
    const clip = this.clipboard;
    const updates: { row: number; col: number; raw: CellRawValue }[] = [];
    const dRow = target.row - clip.sourceRange.start.row;
    const dCol = target.col - clip.sourceRange.start.col;

    this.pushUndo();
    const nextCells = { ...sheet.cells };

    // If cutting from the same sheet, clear source cells first
    let sameSheetAfterCut = clip.isCut && clip.sourceSheetId === sheet.id;
    let updatedSourceCells: Record<string, CellRawValue> | null = null;
    if (clip.isCut) {
      const srcSheet = this.snapshot.sheets.find(s => s.id === clip.sourceSheetId);
      if (srcSheet) {
        const base = sameSheetAfterCut ? nextCells : { ...srcSheet.cells };
        for (let r = clip.sourceRange.start.row; r <= clip.sourceRange.end.row; r++) {
          for (let c = clip.sourceRange.start.col; c <= clip.sourceRange.end.col; c++) {
            delete base[cellKey(r, c)];
          }
        }
        updatedSourceCells = base;
      }
    }

    for (let i = 0; i < clip.rows.length; i++) {
      for (let j = 0; j < clip.rows[i].length; j++) {
        const r = target.row + i;
        const c = target.col + j;
        if (r >= sheet.rowCount || c >= sheet.colCount) continue;
        const cell = clip.rows[i][j];
        let value: CellRawValue;
        if (valuesOnly) {
          value = cell.evaluated === '' ? null : cell.evaluated;
        } else if (typeof cell.raw === 'string' && cell.raw.startsWith('=')) {
          value = clip.isCut ? cell.raw : shiftFormulaReferences(cell.raw, dRow, dCol);
        } else {
          value = cell.raw;
        }
        const k = cellKey(r, c);
        if (value === null || value === '') delete nextCells[k];
        else nextCells[k] = value;
        updates.push({ row: r, col: c, raw: value });
      }
    }

    this.snapshot = {
      ...this.snapshot,
      sheets: this.snapshot.sheets.map(s => {
        if (s.id === sheet.id) return { ...s, cells: nextCells };
        if (clip.isCut && updatedSourceCells && s.id === clip.sourceSheetId) {
          return { ...s, cells: updatedSourceCells };
        }
        return s;
      })
    };
    this.engine.loadSnapshot(this.snapshot);
    if (clip.isCut) this.clipboard = null;
    this.emit();

    return {
      start: target,
      end: {
        row: Math.min(sheet.rowCount - 1, target.row + clip.rows.length - 1),
        col: Math.min(sheet.colCount - 1, target.col + (clip.rows[0]?.length ?? 1) - 1)
      }
    };
  }

  private clipboardMatchesExternal(text: string): boolean {
    if (!this.clipboard) return false;
    const expected = this.clipboard.rows.map(r => r.map(c => c.display).join('\t')).join('\n');
    return text.replace(/\r\n?/g, '\n').replace(/\n$/, '') === expected;
  }

  insertRow(atRow: number, count = 1): void {
    const sheet = this.getActiveSheet();
    this.pushUndo();
    this.engine.insertRows(sheet.name, atRow, count);
    this.snapshot = {
      ...this.snapshot,
      sheets: this.engine.syncStructuralEdit(this.snapshot.sheets, sheet.id, 'row', atRow, count)
    };
    this.emit();
  }

  deleteRow(atRow: number, count = 1): void {
    const sheet = this.getActiveSheet();
    if (sheet.rowCount - count < 1) return;
    this.pushUndo();
    this.engine.deleteRows(sheet.name, atRow, count);
    this.snapshot = {
      ...this.snapshot,
      sheets: this.engine.syncStructuralEdit(this.snapshot.sheets, sheet.id, 'row', atRow, -count)
    };
    this.emit();
  }

  insertCol(atCol: number, count = 1): void {
    const sheet = this.getActiveSheet();
    this.pushUndo();
    this.engine.insertCols(sheet.name, atCol, count);
    this.snapshot = {
      ...this.snapshot,
      sheets: this.engine.syncStructuralEdit(this.snapshot.sheets, sheet.id, 'col', atCol, count)
    };
    this.emit();
  }

  deleteCol(atCol: number, count = 1): void {
    const sheet = this.getActiveSheet();
    if (sheet.colCount - count < 1) return;
    this.pushUndo();
    this.engine.deleteCols(sheet.name, atCol, count);
    this.snapshot = {
      ...this.snapshot,
      sheets: this.engine.syncStructuralEdit(this.snapshot.sheets, sheet.id, 'col', atCol, -count)
    };
    this.emit();
  }

  resizeColumn(col: number, width: number, recordUndo = true): void {
    const sheet = this.getActiveSheet();
    const clamped = Math.max(40, Math.min(600, Math.round(width)));
    if (recordUndo) this.pushUndo();
    this.snapshot = {
      ...this.snapshot,
      sheets: this.snapshot.sheets.map(s =>
        s.id === sheet.id ? { ...s, colWidths: { ...s.colWidths, [col]: clamped } } : s
      )
    };
    this.emit();
  }

  resizeRow(row: number, height: number, recordUndo = true): void {
    const sheet = this.getActiveSheet();
    const clamped = Math.max(20, Math.min(240, Math.round(height)));
    if (recordUndo) this.pushUndo();
    this.snapshot = {
      ...this.snapshot,
      sheets: this.snapshot.sheets.map(s =>
        s.id === sheet.id ? { ...s, rowHeights: { ...s.rowHeights, [row]: clamped } } : s
      )
    };
    this.emit();
  }

  hideColumns(cols: number[]): void {
    const sheet = this.getActiveSheet();
    this.pushUndo();
    const hidden = new Set(sheet.hiddenCols);
    cols.forEach(c => hidden.add(c));
    this.snapshot = {
      ...this.snapshot,
      sheets: this.snapshot.sheets.map(s =>
        s.id === sheet.id ? { ...s, hiddenCols: [...hidden].sort((a, b) => a - b) } : s
      )
    };
    this.emit();
  }

  unhideColumns(cols?: number[]): void {
    const sheet = this.getActiveSheet();
    if (!sheet.hiddenCols.length) return;
    this.pushUndo();
    const toRemove = cols ? new Set(cols) : null;
    const next = toRemove ? sheet.hiddenCols.filter(c => !toRemove.has(c)) : [];
    this.snapshot = {
      ...this.snapshot,
      sheets: this.snapshot.sheets.map(s =>
        s.id === sheet.id ? { ...s, hiddenCols: next } : s
      )
    };
    this.emit();
  }

  hideRows(rows: number[]): void {
    const sheet = this.getActiveSheet();
    this.pushUndo();
    const hidden = new Set(sheet.hiddenRows);
    rows.forEach(r => hidden.add(r));
    this.snapshot = {
      ...this.snapshot,
      sheets: this.snapshot.sheets.map(s =>
        s.id === sheet.id ? { ...s, hiddenRows: [...hidden].sort((a, b) => a - b) } : s
      )
    };
    this.emit();
  }

  unhideRows(rows?: number[]): void {
    const sheet = this.getActiveSheet();
    if (!sheet.hiddenRows.length) return;
    this.pushUndo();
    const toRemove = rows ? new Set(rows) : null;
    const next = toRemove ? sheet.hiddenRows.filter(r => !toRemove.has(r)) : [];
    this.snapshot = {
      ...this.snapshot,
      sheets: this.snapshot.sheets.map(s =>
        s.id === sheet.id ? { ...s, hiddenRows: next } : s
      )
    };
    this.emit();
  }

  setFreezePanes(freezeRows: number, freezeCols: number): void {
    const sheet = this.getActiveSheet();
    this.pushUndo();
    this.snapshot = {
      ...this.snapshot,
      sheets: this.snapshot.sheets.map(s =>
        s.id === sheet.id
          ? {
              ...s,
              freezeRows: Math.max(0, Math.min(20, freezeRows)),
              freezeCols: Math.max(0, Math.min(10, freezeCols))
            }
          : s
      )
    };
    this.emit();
  }

  setActiveSheet(sheetId: string): void {
    if (!this.snapshot.sheets.some(s => s.id === sheetId)) return;
    this.snapshot = { ...this.snapshot, activeSheetId: sheetId };
    this.emit();
  }

  addSheet(requestedName?: string): SheetData {
    this.pushUndo();
    let idx = this.snapshot.sheets.length + 1;
    let name = requestedName?.trim() || `Sheet${idx}`;
    const existing = new Set(this.snapshot.sheets.map(s => s.name.toLowerCase()));
    while (existing.has(name.toLowerCase())) {
      idx++;
      name = `Sheet${idx}`;
    }
    const created = makeSheet(`sheet-${crypto.randomUUID().slice(0, 8)}`, name);
    this.snapshot = {
      sheets: [...this.snapshot.sheets, created],
      activeSheetId: created.id
    };
    this.engine.loadSnapshot(this.snapshot);
    this.emit();
    return created;
  }

  renameSheet(sheetId: string, newName: string): boolean {
    const trimmed = newName.trim();
    if (!trimmed) return false;
    if (this.snapshot.sheets.some(s => s.id !== sheetId && s.name.toLowerCase() === trimmed.toLowerCase())) {
      return false;
    }
    const target = this.snapshot.sheets.find(s => s.id === sheetId);
    if (!target || target.name === trimmed) return false;
    this.pushUndo();
    const oldName = target.name;
    this.engine.renameSheet(oldName, trimmed);

    // Update cross-sheet formula references cleanly using HyperFormula
    this.snapshot = {
      ...this.snapshot,
      sheets: this.snapshot.sheets.map(s =>
        s.id === sheetId ? { ...s, name: trimmed } : s
      )
    };
    // Sync formula strings from engine across all sheets in case another sheet referenced oldName
    this.snapshot = {
      ...this.snapshot,
      sheets: this.snapshot.sheets.map(s => {
        const hfId = this.engine.getSheetIdByName(s.name);
        const nextCells: Record<string, CellRawValue> = {};
        for (const [k, v] of Object.entries(s.cells)) {
          if (typeof v === 'string' && v.startsWith('=')) {
            const { row, col } = parseCellKey(k);
            const updated = this.engine.evaluateCell(s.name, row, col, v);
            nextCells[k] = updated.raw;
          } else {
            nextCells[k] = v;
          }
          void hfId;
        }
        return { ...s, cells: nextCells };
      })
    };
    this.emit();
    return true;
  }

  deleteSheet(sheetId: string): boolean {
    if (this.snapshot.sheets.length <= 1) return false;
    const idx = this.snapshot.sheets.findIndex(s => s.id === sheetId);
    if (idx < 0) return false;
    this.pushUndo();
    const remaining = this.snapshot.sheets.filter(s => s.id !== sheetId);
    const nextActive =
      this.snapshot.activeSheetId === sheetId
        ? remaining[Math.max(0, idx - 1)].id
        : this.snapshot.activeSheetId;
    this.snapshot = { sheets: remaining, activeSheetId: nextActive };
    this.engine.loadSnapshot(this.snapshot);
    this.emit();
    return true;
  }

  reorderSheet(sheetId: string, newIndex: number): void {
    const idx = this.snapshot.sheets.findIndex(s => s.id === sheetId);
    if (idx < 0) return;
    const bounded = Math.max(0, Math.min(this.snapshot.sheets.length - 1, newIndex));
    if (bounded === idx) return;
    this.pushUndo();
    const copy = this.snapshot.sheets.slice();
    const [moved] = copy.splice(idx, 1);
    copy.splice(bounded, 0, moved);
    this.snapshot = { ...this.snapshot, sheets: copy };
    this.emit();
  }

  findMatches(query: string, options: FindOptions = {}): SearchHit[] {
    if (!query) return [];
    const sheets = options.allSheets ? this.snapshot.sheets : [this.getActiveSheet()];
    const needle = options.matchCase ? query : query.toLowerCase();
    const hits: SearchHit[] = [];

    for (const sheet of sheets) {
      const entries = Object.keys(sheet.cells)
        .map(k => ({ key: k, ...parseCellKey(k) }))
        .sort((a, b) => a.row - b.row || a.col - b.col);

      for (const { row, col, key } of entries) {
        const raw = sheet.cells[key];
        if (raw === null || raw === '') continue;
        const evalCell = this.engine.evaluateCell(sheet.name, row, col, raw);
        const target = options.searchFormulas ? String(raw) : evalCell.display;
        const hay = options.matchCase ? target : target.toLowerCase();
        const matched = options.entireCell ? hay === needle : hay.includes(needle);
        if (matched) {
          hits.push({
            sheetId: sheet.id,
            sheetName: sheet.name,
            row,
            col,
            display: evalCell.display,
            raw: String(raw)
          });
        }
      }
    }
    return hits;
  }

  replaceMatches(
    query: string,
    replacement: string,
    options: FindOptions = {},
    hitToReplace?: SearchHit
  ): number {
    const hits = hitToReplace ? [hitToReplace] : this.findMatches(query, options);
    if (!hits.length) return 0;

    this.pushUndo();
    const bySheet = new Map<string, SearchHit[]>();
    for (const h of hits) {
      const list = bySheet.get(h.sheetId) ?? [];
      list.push(h);
      bySheet.set(h.sheetId, list);
    }

    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, options.matchCase ? 'g' : 'gi');

    this.snapshot = {
      ...this.snapshot,
      sheets: this.snapshot.sheets.map(s => {
        const list = bySheet.get(s.id);
        if (!list) return s;
        const nextCells = { ...s.cells };
        for (const h of list) {
          const k = cellKey(h.row, h.col);
          const current = String(nextCells[k] ?? '');
          const nextStr = options.entireCell ? replacement : current.replace(regex, replacement);
          const parsed = parseUserInput(nextStr);
          if (parsed === null) delete nextCells[k];
          else nextCells[k] = parsed;
        }
        return { ...s, cells: nextCells };
      })
    };
    this.engine.loadSnapshot(this.snapshot);
    this.emit();
    return hits.length;
  }

  /**
   * Excel Ctrl+Arrow navigation: jumps to the edge of the current contiguous non-empty block,
   * or if on an edge/empty cell, jumps to the next non-empty cell in that direction (or sheet edge).
   */
  findJumpTarget(fromRow: number, fromCol: number, dRow: number, dCol: number): CellAddress {
    const sheet = this.getActiveSheet();
    const hiddenR = new Set(sheet.hiddenRows);
    const hiddenC = new Set(sheet.hiddenCols);
    const hasVal = (r: number, c: number) => {
      const v = sheet.cells[cellKey(r, c)];
      return v !== undefined && v !== null && v !== '';
    };

    const maxR = sheet.rowCount - 1;
    const maxC = sheet.colCount - 1;
    const stepR = Math.sign(dRow);
    const stepC = Math.sign(dCol);

    // Collect sorted non-empty coordinates in the target line for fast O(non-empty) jumping across 100k rows
    if (stepR !== 0) {
      const populatedRows = Object.keys(sheet.cells)
        .map(parseCellKey)
        .filter(p => p.col === fromCol && hasVal(p.row, p.col) && !hiddenR.has(p.row))
        .map(p => p.row)
        .sort((a, b) => a - b);

      const startFilled = hasVal(fromRow, fromCol);
      const nextFilled = hasVal(fromRow + stepR, fromCol);
      if (startFilled && nextFilled) {
        // Walk contiguous block
        let cur = fromRow;
        while (cur + stepR >= 0 && cur + stepR <= maxR && hasVal(cur + stepR, fromCol)) {
          cur += stepR;
        }
        return { row: cur, col: fromCol };
      }
      if (stepR > 0) {
        const next = populatedRows.find(r => r > fromRow);
        return { row: next ?? maxR, col: fromCol };
      }
      const prev = [...populatedRows].reverse().find(r => r < fromRow);
      return { row: prev ?? 0, col: fromCol };
    }

    if (stepC !== 0) {
      const populatedCols = Object.keys(sheet.cells)
        .map(parseCellKey)
        .filter(p => p.row === fromRow && hasVal(p.row, p.col) && !hiddenC.has(p.col))
        .map(p => p.col)
        .sort((a, b) => a - b);

      const startFilled = hasVal(fromRow, fromCol);
      const nextFilled = hasVal(fromRow, fromCol + stepC);
      if (startFilled && nextFilled) {
        let cur = fromCol;
        while (cur + stepC >= 0 && cur + stepC <= maxC && hasVal(fromRow, cur + stepC)) {
          cur += stepC;
        }
        return { row: fromRow, col: cur };
      }
      if (stepC > 0) {
        const next = populatedCols.find(c => c > fromCol);
        return { row: fromRow, col: next ?? maxC };
      }
      const prev = [...populatedCols].reverse().find(c => c < fromCol);
      return { row: fromRow, col: prev ?? 0 };
    }

    return { row: fromRow, col: fromCol };
  }

  destroy(): void {
    this.engine.destroy();
  }
}
