import { describe, expect, it } from 'vitest';
import { parseCellInput } from '../src/model/cellInput';
import { CommandHistory } from '../src/model/history';
import {
  exportSheetToCsv,
  exportSheetToJson,
  importSheetFromJson
} from '../src/model/serialization';
import {
  collectSelectedNonEmptyCells,
  formatSelectionLabel,
  getSelectionSlotCount,
  isCellSelected,
  type SelectionArea
} from '../src/model/selection';
import { SparseSheet } from '../src/model/sparseSheet';
import { useSheetStore } from '../src/store/useSheetStore';

describe('Stage 2 selection model', () => {
  it('supports single cells, ranges, whole infinite rows/cols, and multi-area Ctrl+click', () => {
    const areas: SelectionArea[] = [
      { kind: 'range', start: { row: -2, col: -2 }, end: { row: 0, col: 0 } },
      { kind: 'rows', startRow: 5, endRow: 6 },
      { kind: 'cols', startCol: -4, endCol: -4 }
    ];

    expect(isCellSelected(-1, -1, areas)).toBe(true);
    expect(isCellSelected(5, 999999, areas)).toBe(true);
    expect(isCellSelected(-999999, -4, areas)).toBe(true);
    expect(isCellSelected(3, 3, areas)).toBe(false);
    expect(getSelectionSlotCount(areas)).toBe(Infinity);
    expect(formatSelectionLabel({ row: 0, col: 0 }, areas)).toBe('A0 (3 areas)');
  });

  it('collects only non-empty cells inside infinite row/col selections without duplicates', () => {
    const sheet = new SparseSheet();
    sheet.setCell(5, -100, { value: 'left' });
    sheet.setCell(5, 5000, { value: 'right' });
    sheet.setCell(6, -4, { value: 'overlap' });
    sheet.setCell(10, 10, { value: 'outside' });

    const areas: SelectionArea[] = [
      { kind: 'rows', startRow: 5, endRow: 6 },
      { kind: 'cols', startCol: -4, endCol: -4 }
    ];

    const hits = collectSelectedNonEmptyCells(sheet, areas);
    expect(hits).toHaveLength(3);
    expect(hits.map(h => h.record.value).sort()).toEqual(['left', 'overlap', 'right']);
  });
});

describe('Stage 2 delta-based command undo/redo', () => {
  it('stores only changed CellPatches and restores zero-memory tiles on undo', () => {
    const sheet = new SparseSheet();
    const history = new CommandHistory();

    history.apply(sheet, 'Set -A-1', [
      { row: -1, col: -1, before: undefined, after: { value: 42 } }
    ]);
    expect(sheet.size).toBe(1);
    expect(sheet.tileCount).toBe(1);
    expect(history.canUndo).toBe(true);

    history.apply(sheet, 'Update -A-1', [
      { row: -1, col: -1, before: { value: 42 }, after: { value: 99 } }
    ]);
    expect(sheet.getCell(-1, -1)?.value).toBe(99);
    expect(history.undoCount).toBe(2);

    history.undo(sheet);
    expect(sheet.getCell(-1, -1)?.value).toBe(42);
    expect(history.canRedo).toBe(true);

    history.undo(sheet);
    expect(sheet.size).toBe(0);
    expect(sheet.tileCount).toBe(0); // tile freed!

    history.redo(sheet);
    expect(sheet.getCell(-1, -1)?.value).toBe(42);
  });
});

describe('Stage 2 cell input & large delete confirmation', () => {
  it('parses numbers, negative numbers, booleans, formulas, and empty clear', () => {
    expect(parseCellInput('')).toBeNull();
    expect(parseCellInput('-42.5')?.value).toBe(-42.5);
    expect(parseCellInput('TRUE')?.value).toBe(true);
    expect(parseCellInput('=SUM(A0:B2)')?.formula).toBe('=SUM(A0:B2)');
    expect(parseCellInput('Olive Market')?.value).toBe('Olive Market');
  });

  it('asks for confirmation before deleting a large populated area and supports undo', () => {
    useSheetStore.setState({
      sheet: new SparseSheet(),
      history: new CommandHistory(),
      pendingDelete: null
    });
    const store = useSheetStore.getState();

    // Populate 30 cells in row 2 across wide columns
    for (let c = 0; c < 30; c++) {
      store.setCellValueDirect(2, c * 30, String(c + 1));
    }
    expect(useSheetStore.getState().sheet.size).toBe(30);

    // Select whole row 2 (infinite slots, 30 filled cells -> triggers guard)
    store.setSelection({ row: 2, col: 0 }, [{ kind: 'rows', startRow: 2, endRow: 2 }]);
    store.requestClearSelection();

    const pending = useSheetStore.getState().pendingDelete;
    expect(pending).not.toBeNull();
    expect(pending?.affectedCells).toBe(30);
    expect(pending?.isInfiniteSpan).toBe(true);
    expect(useSheetStore.getState().sheet.size).toBe(30); // not cleared yet

    // Confirm delete -> clears all 30 cells & frees tiles
    store.confirmPendingDelete();
    expect(useSheetStore.getState().pendingDelete).toBeNull();
    expect(useSheetStore.getState().sheet.size).toBe(0);
    expect(useSheetStore.getState().sheet.tileCount).toBe(0);

    // Undo restores all 30 cells in one command
    store.undo();
    expect(useSheetStore.getState().sheet.size).toBe(30);
  });

  it('round-trips compact JSON and sanitizes CSV formula-injection while keeping negative numbers', () => {
    const sheet = new SparseSheet();
    sheet.setCell(-1, -1, { value: '=CMD()' });
    sheet.setCell(0, 0, { value: -42.5 });
    sheet.setCell(0, 1, { value: '@admin' });

    const json = exportSheetToJson(sheet);
    const restored = importSheetFromJson(json);
    expect(restored.size).toBe(3);
    expect(restored.getCell(-1, -1)?.value).toBe('=CMD()');
    expect(restored.getCell(0, 0)?.value).toBe(-42.5);

    const csv = exportSheetToCsv(sheet);
    expect(csv).toContain('"\'=CMD()"');
    expect(csv).toContain('"-42.5"');
    expect(csv).toContain('"\'@admin"');
  });
});
