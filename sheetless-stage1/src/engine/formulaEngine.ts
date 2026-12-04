import { DetailedCellError, HyperFormula } from 'hyperformula';
import type { CellRawValue, EvaluatedCell, SheetData, WorkbookSnapshot } from '../model/types';
import { cellKey, parseCellKey } from '../model/address';
import { ensureExcelPluginsRegistered } from './excelPlugins';

export class FormulaEngine {
  private hf: HyperFormula;

  constructor(snapshot?: WorkbookSnapshot) {
    ensureExcelPluginsRegistered();
    this.hf = HyperFormula.buildEmpty({
      licenseKey: 'gpl-v3',
      maxRows: 200_000,
      maxColumns: 1_000,
      smartRounding: true
    });
    // Support Excel-style bare TRUE / FALSE literals inside formulas
    this.hf.addNamedExpression('TRUE', '=TRUE()');
    this.hf.addNamedExpression('FALSE', '=FALSE()');
    if (snapshot) {
      this.loadSnapshot(snapshot);
    }
  }

  loadSnapshot(snapshot: WorkbookSnapshot): void {
    for (const existing of this.hf.getSheetNames()) {
      const id = this.hf.getSheetId(existing);
      if (id !== undefined) this.hf.removeSheet(id);
    }
    for (const sheet of snapshot.sheets) {
      const name = this.hf.addSheet(sheet.name);
      const sheetId = this.hf.getSheetId(name);
      if (sheetId === undefined) continue;
      this.hf.batch(() => {
        for (const [key, raw] of Object.entries(sheet.cells)) {
          if (raw === null || raw === '') continue;
          const { row, col } = parseCellKey(key);
          this.hf.setCellContents({ sheet: sheetId, row, col }, [[raw]]);
        }
      });
    }
  }

  setCell(sheetName: string, row: number, col: number, raw: CellRawValue): void {
    const sheetId = this.getSheetIdByName(sheetName);
    this.hf.setCellContents({ sheet: sheetId, row, col }, [[raw === '' ? null : raw]]);
  }

  setCellsBatch(sheetName: string, updates: { row: number; col: number; raw: CellRawValue }[]): void {
    const sheetId = this.getSheetIdByName(sheetName);
    this.hf.batch(() => {
      for (const u of updates) {
        this.hf.setCellContents({ sheet: sheetId, row: u.row, col: u.col }, [[u.raw === '' ? null : u.raw]]);
      }
    });
  }

  getSheetIdByName(name: string): number {
    const id = this.hf.getSheetId(name);
    if (id === undefined) throw new Error(`Sheet "${name}" not found in engine`);
    return id;
  }

  evaluateCell(sheetName: string, row: number, col: number, raw: CellRawValue): EvaluatedCell {
    const isFormula = typeof raw === 'string' && raw.startsWith('=');
    if (raw === null || raw === undefined || raw === '') {
      return { raw: null, evaluated: null, display: '', isError: false, isFormula: false };
    }

    const sheetId = this.hf.getSheetId(sheetName);
    if (sheetId === undefined) {
      return { raw, evaluated: raw, display: String(raw), isError: false, isFormula };
    }

    const val = this.hf.getCellValue({ sheet: sheetId, row, col });
    if (val instanceof DetailedCellError) {
      return {
        raw,
        evaluated: val.value,
        display: val.value,
        isError: true,
        isFormula
      };
    }
    if (val === null || val === undefined) {
      return { raw, evaluated: '', display: '', isError: false, isFormula };
    }
    if (typeof val === 'boolean') {
      return { raw, evaluated: val, display: val ? 'TRUE' : 'FALSE', isError: false, isFormula };
    }
    if (typeof val === 'number') {
      const display = Number.isInteger(val) ? String(val) : String(Number(val.toPrecision(12)));
      return { raw, evaluated: val, display, isError: false, isFormula };
    }
    return {
      raw,
      evaluated: val as CellRawValue,
      display: String(val),
      isError: false,
      isFormula
    };
  }

  /**
   * Synchronizes sparse cells in O(non-empty cells) after a structural row/col insert or delete,
   * pulling HyperFormula's rewritten formulas (including #REF! on deleted targets).
   */
  syncStructuralEdit(
    sheets: SheetData[],
    targetSheetId: string,
    axis: 'row' | 'col',
    index: number,
    delta: number
  ): SheetData[] {
    return sheets.map(s => {
      const hfSheetId = this.hf.getSheetId(s.name);
      const nextCells: Record<string, CellRawValue> = {};
      const isTarget = s.id === targetSheetId;

      for (const [key, raw] of Object.entries(s.cells)) {
        const { row, col } = parseCellKey(key);
        let nr = row;
        let nc = col;

        if (isTarget) {
          if (axis === 'row') {
            if (delta < 0 && row >= index && row < index - delta) continue;
            if (row >= index) nr = row + delta;
          } else {
            if (delta < 0 && col >= index && col < index - delta) continue;
            if (col >= index) nc = col + delta;
          }
        }

        if (hfSheetId !== undefined && typeof raw === 'string' && raw.startsWith('=')) {
          const updated = this.hf.getCellSerialized({ sheet: hfSheetId, row: nr, col: nc });
          if (updated !== null && updated !== undefined && updated !== '') {
            nextCells[cellKey(nr, nc)] = updated as CellRawValue;
          }
        } else {
          nextCells[cellKey(nr, nc)] = raw;
        }
      }

      if (!isTarget) return { ...s, cells: nextCells };

      // Shift colWidths / rowHeights / hidden / freeze panes on target sheet
      if (axis === 'row') {
        const nextRowHeights: Record<number, number> = {};
        for (const [k, h] of Object.entries(s.rowHeights)) {
          const r = Number(k);
          if (delta < 0 && r >= index && r < index - delta) continue;
          nextRowHeights[r >= index ? r + delta : r] = h;
        }
        const nextHiddenRows = s.hiddenRows
          .filter(r => !(delta < 0 && r >= index && r < index - delta))
          .map(r => (r >= index ? r + delta : r));
        return {
          ...s,
          rowCount: Math.max(1, s.rowCount + delta),
          cells: nextCells,
          rowHeights: nextRowHeights,
          hiddenRows: nextHiddenRows
        };
      }

      const nextColWidths: Record<number, number> = {};
      for (const [k, w] of Object.entries(s.colWidths)) {
        const c = Number(k);
        if (delta < 0 && c >= index && c < index - delta) continue;
        nextColWidths[c >= index ? c + delta : c] = w;
      }
      const nextHiddenCols = s.hiddenCols
        .filter(c => !(delta < 0 && c >= index && c < index - delta))
        .map(c => (c >= index ? c + delta : c));
      return {
        ...s,
        colCount: Math.max(1, s.colCount + delta),
        cells: nextCells,
        colWidths: nextColWidths,
        hiddenCols: nextHiddenCols
      };
    });
  }

  insertRows(sheetName: string, atRow: number, count = 1): void {
    const sheetId = this.getSheetIdByName(sheetName);
    this.hf.addRows(sheetId, [atRow, count]);
  }

  deleteRows(sheetName: string, atRow: number, count = 1): void {
    const sheetId = this.getSheetIdByName(sheetName);
    this.hf.removeRows(sheetId, [atRow, count]);
  }

  insertCols(sheetName: string, atCol: number, count = 1): void {
    const sheetId = this.getSheetIdByName(sheetName);
    this.hf.addColumns(sheetId, [atCol, count]);
  }

  deleteCols(sheetName: string, atCol: number, count = 1): void {
    const sheetId = this.getSheetIdByName(sheetName);
    this.hf.removeColumns(sheetId, [atCol, count]);
  }

  renameSheet(oldName: string, newName: string): void {
    const sheetId = this.getSheetIdByName(oldName);
    this.hf.renameSheet(sheetId, newName);
  }

  destroy(): void {
    this.hf.destroy();
  }
}
