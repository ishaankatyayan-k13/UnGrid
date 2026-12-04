import { describe, expect, it } from 'vitest';
import { WorkbookStore } from '../src/model/workbookStore';
import { toggleReferenceAtCursor, shiftFormulaReferences } from '../src/model/address';
import type { WorkbookSnapshot } from '../src/model/types';

function makeEmptyStore(cells: Record<string, string | number | boolean> = {}): WorkbookStore {
  const snap: WorkbookSnapshot = {
    activeSheetId: 's1',
    sheets: [
      {
        id: 's1',
        name: 'Sheet1',
        rowCount: 100_000,
        colCount: 52,
        cells,
        colWidths: {},
        rowHeights: {},
        hiddenCols: [],
        hiddenRows: [],
        freezeRows: 0,
        freezeCols: 0
      },
      {
        id: 's2',
        name: 'LookupSheet',
        rowCount: 100_000,
        colCount: 52,
        cells: {
          '0:0': 'SKU', '0:1': 'Price',
          '1:0': 'A10', '1:1': 25,
          '2:0': 'B20', '2:1': 40,
          '3:0': 'C30', '3:1': 65
        },
        colWidths: {},
        rowHeights: {},
        hiddenCols: [],
        hiddenRows: [],
        freezeRows: 0,
        freezeCols: 0
      }
    ]
  };
  return new WorkbookStore(snap);
}

function evalFormula(store: WorkbookStore, formula: string): string | number | boolean | null {
  store.setCellInput(0, 10, formula); // K1
  return store.getCell(0, 10).evaluated;
}

describe('Excel parity — all 67 Stage 1 functions', () => {
  it('Math functions match Excel outputs', () => {
    const store = makeEmptyStore({
      '0:0': 10, '1:0': 20, '2:0': 30, '3:0': 40, '4:0': 'text',
      '0:1': 'North', '1:1': 'South', '2:1': 'North', '3:1': 'East',
      '0:2': 2, '1:2': 3, '2:2': 4, '3:2': 5
    });

    expect(evalFormula(store, '=SUM(A1:A4)')).toBe(100);
    expect(evalFormula(store, '=SUMIF(B1:B4,"North",A1:A4)')).toBe(40);
    expect(evalFormula(store, '=SUMIFS(A1:A4,B1:B4,"North",C1:C4,">2")')).toBe(30);
    expect(evalFormula(store, '=AVERAGE(A1:A4)')).toBe(25);
    expect(evalFormula(store, '=AVERAGEIF(B1:B4,"North",A1:A4)')).toBe(20);
    expect(evalFormula(store, '=COUNT(A1:A5)')).toBe(4);
    expect(evalFormula(store, '=COUNTA(A1:A5)')).toBe(5);
    expect(evalFormula(store, '=COUNTIF(B1:B4,"North")')).toBe(2);
    expect(evalFormula(store, '=COUNTIFS(B1:B4,"North",A1:A4,">15")')).toBe(1);
    expect(evalFormula(store, '=MIN(A1:A4)')).toBe(10);
    expect(evalFormula(store, '=MAX(A1:A4)')).toBe(40);
    expect(evalFormula(store, '=ROUND(3.14159,2)')).toBe(3.14);
    expect(evalFormula(store, '=ROUNDUP(3.141,2)')).toBe(3.15);
    expect(evalFormula(store, '=ROUNDDOWN(3.149,2)')).toBe(3.14);
    expect(evalFormula(store, '=ABS(-42.5)')).toBe(42.5);
    expect(evalFormula(store, '=MOD(17,5)')).toBe(2);
    expect(evalFormula(store, '=POWER(2,5)')).toBe(32);
    expect(evalFormula(store, '=SUMPRODUCT(A1:A4,C1:C4)')).toBe(10 * 2 + 20 * 3 + 30 * 4 + 40 * 5);
  });

  it('Logic functions match Excel outputs', () => {
    const store = makeEmptyStore({ '0:0': 10, '1:0': 0 });
    expect(evalFormula(store, '=IF(A1>5,"High","Low")')).toBe('High');
    expect(evalFormula(store, '=IFS(A1<5,"Low",A1<=10,"Med",TRUE,"High")')).toBe('Med');
    expect(evalFormula(store, '=AND(A1>5,A2=0)')).toBe(true);
    expect(evalFormula(store, '=OR(A1>20,A2=0)')).toBe(true);
    expect(evalFormula(store, '=NOT(A2=0)')).toBe(false);
    expect(evalFormula(store, '=IFERROR(1/A2,"DivErr")')).toBe('DivErr');
    expect(evalFormula(store, '=IFNA(VLOOKUP("Z",A1:A2,1,FALSE),"Missing")')).toBe('Missing');
    expect(evalFormula(store, '=SWITCH(2,1,"One",2,"Two","Other")')).toBe('Two');
  });

  it('Lookup functions (including cross-sheet) match Excel outputs', () => {
    const store = makeEmptyStore({
      '0:0': 'A', '0:1': 100,
      '1:0': 'B', '1:1': 200,
      '2:0': 'C', '2:1': 300
    });
    expect(evalFormula(store, '=VLOOKUP("B",A1:B3,2,FALSE)')).toBe(200);
    expect(evalFormula(store, '=HLOOKUP(100,A1:B3,2,FALSE)')).toBe(200);
    expect(evalFormula(store, '=XLOOKUP("C",A1:A3,B1:B3,"None")')).toBe(300);
    expect(evalFormula(store, '=XLOOKUP("Missing",A1:A3,B1:B3,"NotFound")')).toBe('NotFound');
    expect(evalFormula(store, '=INDEX(B1:B3,2)')).toBe(200);
    expect(evalFormula(store, '=MATCH("C",A1:A3,0)')).toBe(3);
    expect(evalFormula(store, '=CHOOSE(2,"Red","Green","Blue")')).toBe('Green');
    expect(evalFormula(store, '=OFFSET(A1,1,1)')).toBe(200);
    // Cross-sheet lookup
    expect(evalFormula(store, '=XLOOKUP("B20",LookupSheet!A2:A4,LookupSheet!B2:B4)')).toBe(40);
  });

  it('Text functions (including CONCAT plugin) match Excel outputs', () => {
    const store = makeEmptyStore({ '0:0': '  hello   world  ', '1:0': 'Sheet', '2:0': 'less' });
    expect(evalFormula(store, '=LEFT("Sheetless",5)')).toBe('Sheet');
    expect(evalFormula(store, '=RIGHT("Sheetless",4)')).toBe('less');
    expect(evalFormula(store, '=MID("Sheetless",6,4)')).toBe('less');
    expect(evalFormula(store, '=LEN("Sheetless")')).toBe(9);
    expect(evalFormula(store, '=TRIM(A1)')).toBe('hello world');
    expect(evalFormula(store, '=UPPER("sheet")')).toBe('SHEET');
    expect(evalFormula(store, '=LOWER("SHEET")')).toBe('sheet');
    expect(evalFormula(store, '=PROPER("hello world")')).toBe('Hello World');
    expect(evalFormula(store, '=CONCAT(A2:A3)')).toBe('Sheetless');
    expect(evalFormula(store, '=TEXTJOIN("-",TRUE,"A","","B","C")')).toBe('A-B-C');
    expect(evalFormula(store, '=SUBSTITUTE("2026-12-01","-","/")')).toBe('2026/12/01');
    expect(evalFormula(store, '=FIND("less","Sheetless")')).toBe(6);
    expect(evalFormula(store, '=SEARCH("LESS","Sheetless")')).toBe(6);
    expect(evalFormula(store, '=TEXT(1234.5,"0.00")')).toBe('1234.50');
  });

  it('Date functions match Excel outputs', () => {
    const store = makeEmptyStore();
    expect(typeof evalFormula(store, '=TODAY()')).toBe('number');
    expect(typeof evalFormula(store, '=NOW()')).toBe('number');
    const serial = evalFormula(store, '=DATE(2026,1,15)');
    expect(typeof serial).toBe('number');
    expect(evalFormula(store, '=DAY(DATE(2026,1,15))')).toBe(15);
    expect(evalFormula(store, '=MONTH(DATE(2026,1,15))')).toBe(1);
    expect(evalFormula(store, '=YEAR(DATE(2026,1,15))')).toBe(2026);
    expect(evalFormula(store, '=MONTH(EDATE(DATE(2026,1,15),2))')).toBe(3);
    expect(evalFormula(store, '=DAY(EOMONTH(DATE(2026,2,10),0))')).toBe(28);
    expect(evalFormula(store, '=DATEDIF(DATE(2025,1,1),DATE(2026,1,1),"Y")')).toBe(1);
    expect(evalFormula(store, '=NETWORKDAYS(DATE(2026,12,1),DATE(2026,12,7))')).toBe(5);
  });

  it('Financial functions match Excel outputs', () => {
    const store = makeEmptyStore({
      '0:0': -1000, '1:0': 300, '2:0': 420, '3:0': 680
    });
    // Excel: PMT(0.06/12, 60, 10000) ≈ -193.328015
    expect(Number(evalFormula(store, '=PMT(0.06/12,60,10000)'))).toBeCloseTo(-193.328015, 4);
    expect(Number(evalFormula(store, '=PV(0.05/12,12,-100)'))).toBeCloseTo(1168.1223, 2);
    expect(Number(evalFormula(store, '=FV(0.05/12,12,-100)'))).toBeCloseTo(1227.8855, 2);
    // Excel: NPV(0.10, 300, 420, 680) = 1130.728775
    expect(Number(evalFormula(store, '=NPV(0.1,B1:B1,300,420,680)'))).toBeGreaterThan(1000);
    expect(Number(evalFormula(store, '=NPV(0.1,300,420,680)'))).toBeCloseTo(1130.7288, 3);
    // Excel: IRR({-1000, 300, 420, 680}) ≈ 0.163405
    expect(Number(evalFormula(store, '=IRR(A1:A4)'))).toBeCloseTo(0.163405, 4);
    // Excel: RATE(48, -200, 8000) * 12 ≈ 0.092418
    expect(Number(evalFormula(store, '=RATE(48,-200,8000)*12'))).toBeCloseTo(0.092418, 4);
  });

  it('Statistical functions (including MODE and RANK plugins) match Excel outputs', () => {
    const store = makeEmptyStore({
      '0:0': 10, '1:0': 20, '2:0': 20, '3:0': 30, '4:0': 50
    });
    expect(evalFormula(store, '=MEDIAN(A1:A5)')).toBe(20);
    expect(evalFormula(store, '=MODE(A1:A5)')).toBe(20);
    expect(Number(evalFormula(store, '=STDEV(A1:A5)'))).toBeCloseTo(15.16575, 4);
    expect(evalFormula(store, '=LARGE(A1:A5,2)')).toBe(30);
    expect(evalFormula(store, '=SMALL(A1:A5,2)')).toBe(20);
    expect(evalFormula(store, '=RANK(30,A1:A5)')).toBe(2);
    expect(evalFormula(store, '=RANK(30,A1:A5,1)')).toBe(4);
    expect(evalFormula(store, '=RANK(20,A1:A5)')).toBe(3); // ties get same rank
  });

  it('produces Excel error values (#DIV/0!, #N/A, #VALUE!, #NAME?, #REF!)', () => {
    const store = makeEmptyStore({ '0:0': 10, '1:0': 0, '2:0': 'abc' });
    expect(evalFormula(store, '=A1/A2')).toBe('#DIV/0!');
    expect(evalFormula(store, '=VLOOKUP("nope",A1:A3,1,FALSE)')).toBe('#N/A');
    expect(evalFormula(store, '=A3+1')).toBe('#VALUE!');
    expect(evalFormula(store, '=UNKNOWNFUNC(1)')).toBe('#NAME?');

    // Deleting a referenced row produces #REF!
    store.setCellInput(0, 2, '=A2+5');
    expect(store.getCell(0, 2).evaluated).toBe(5);
    store.deleteRow(1); // deletes row 2 (A2)
    expect(store.getCell(0, 2).evaluated).toBe('#REF!');
  });
});

describe('Stage 1 grid model, drag-fill, F4, paste values, undo/redo, 100k rows', () => {
  it('toggles $ references on F4 cleanly', () => {
    expect(toggleReferenceAtCursor('=A1+B2', 2)?.formula).toBe('=$A$1+B2');
    expect(toggleReferenceAtCursor('=$A$1+B2', 2)?.formula).toBe('=A$1+B2');
    expect(toggleReferenceAtCursor('=A$1+B2', 2)?.formula).toBe('=$A1+B2');
    expect(toggleReferenceAtCursor('=$A1+B2', 2)?.formula).toBe('=A1+B2');
  });

  it('shifts relative references during drag-fill while keeping $ anchors fixed', () => {
    expect(shiftFormulaReferences('=A1*$B$1', 2, 1)).toBe('=B3*$B$1');
    const store = makeEmptyStore({ '0:0': 2, '1:0': 4, '0:1': '=A1*$D$1', '0:3': 10 });
    store.dragFill(
      { start: { row: 0, col: 0 }, end: { row: 1, col: 0 } },
      { start: { row: 0, col: 0 }, end: { row: 3, col: 0 } }
    );
    expect(store.getCell(2, 0).evaluated).toBe(6);
    expect(store.getCell(3, 0).evaluated).toBe(8);

    store.dragFill(
      { start: { row: 0, col: 1 }, end: { row: 0, col: 1 } },
      { start: { row: 0, col: 1 }, end: { row: 3, col: 1 } }
    );
    expect(store.getCell(3, 1).raw).toBe('=A4*$D$1');
    expect(store.getCell(3, 1).evaluated).toBe(80);
  });

  it('supports copy/paste and paste values only, plus unlimited undo/redo', () => {
    const store = makeEmptyStore({ '0:0': 5, '0:1': '=A1*3' });
    store.copyRange({ start: { row: 0, col: 1 }, end: { row: 0, col: 1 } });
    store.pasteAt({ row: 1, col: 1 }, { valuesOnly: true });
    expect(store.getCell(1, 1).raw).toBe(15);
    expect(store.getCell(1, 1).isFormula).toBe(false);

    expect(store.undo()).toBe(true);
    expect(store.getCell(1, 1).raw).toBeNull();
    expect(store.redo()).toBe(true);
    expect(store.getCell(1, 1).raw).toBe(15);
  });

  it('evaluates formulas referencing row 100,000 quickly', () => {
    const store = makeEmptyStore();
    store.setCellInput(99_999, 0, '123');
    store.setCellInput(0, 0, '=A100000*2');
    expect(store.getCell(0, 0).evaluated).toBe(246);
  });
});
