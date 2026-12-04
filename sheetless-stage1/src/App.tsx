import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Toolbar } from './components/Toolbar';
import { VirtualGrid } from './components/VirtualGrid';
import { SheetTabs } from './components/SheetTabs';
import { FindReplaceModal } from './components/FindReplaceModal';
import type { CellAddress, CellRange } from './model/types';
import { normalizeRange } from './model/address';
import { WorkbookStore, type SearchHit } from './model/workbookStore';

export const App: React.FC = () => {
  const [store] = useState(() => new WorkbookStore());
  const [, setTick] = useState(0);

  const [activeCell, setActiveCell] = useState<CellAddress>({ row: 0, col: 0 });
  const [selection, setSelection] = useState<CellRange>({
    start: { row: 0, col: 0 },
    end: { row: 0, col: 0 }
  });
  const [formulaDraft, setFormulaDraft] = useState('');
  const [findOpen, setFindOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState('Ready · HyperFormula 3.5 (GPLv3)');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try { return localStorage.getItem('sheetless-s1-theme') === 'dark' ? 'dark' : 'light'; }
    catch { return 'light'; }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('sheetless-s1-theme', theme); } catch { /* ignore */ }
  }, [theme]);

  useEffect(() => {
    const unsub = store.subscribe(() => setTick(t => t + 1));
    return () => { unsub(); store.destroy(); };
  }, [store]);

  const snapshot = store.getSnapshot();
  const sheet = store.getActiveSheet();

  // Keep formula bar synced with active cell
  useEffect(() => {
    const cell = store.getCell(activeCell.row, activeCell.col, sheet.id);
    setFormulaDraft(cell.raw === null ? '' : String(cell.raw));
  }, [activeCell.row, activeCell.col, sheet.id, snapshot, store]);

  const handleSelect = useCallback((nextActive: CellAddress, nextRange: CellRange) => {
    setActiveCell(nextActive);
    setSelection(nextRange);
  }, []);

  const handleCopy = useCallback(async () => {
    const tsv = store.copyRange(selection, false);
    try { await navigator.clipboard?.writeText(tsv); } catch { /* fallback in store */ }
    setStatusMsg('Copied selection to clipboard.');
  }, [store, selection]);

  const handleCut = useCallback(async () => {
    const tsv = store.copyRange(selection, true);
    try { await navigator.clipboard?.writeText(tsv); } catch { /* fallback in store */ }
    setStatusMsg('Cut selection.');
  }, [store, selection]);

  const handlePaste = useCallback(async (valuesOnly: boolean) => {
    let externalText: string | undefined;
    try {
      if (navigator.clipboard?.readText) {
        externalText = await navigator.clipboard.readText();
      }
    } catch { /* fallback to internal clipboard */ }

    const pastedRange = store.pasteAt(activeCell, { valuesOnly, externalText });
    if (pastedRange) {
      setSelection(pastedRange);
      setStatusMsg(valuesOnly ? 'Pasted values only.' : 'Pasted selection.');
    }
  }, [store, activeCell]);

  const handleHideRow = () => {
    const norm = normalizeRange(selection);
    const rows: number[] = [];
    for (let r = norm.start.row; r <= norm.end.row && rows.length < 500; r++) rows.push(r);
    store.hideRows(rows);
    setStatusMsg(`Hid ${rows.length} row(s).`);
  };

  const handleHideCol = () => {
    const norm = normalizeRange(selection);
    const cols: number[] = [];
    for (let c = norm.start.col; c <= norm.end.col; c++) cols.push(c);
    store.hideColumns(cols);
    setStatusMsg(`Hid ${cols.length} column(s).`);
  };

  const freezeActive = sheet.freezeRows > 0 || sheet.freezeCols > 0;
  const handleToggleFreeze = () => {
    if (freezeActive) {
      store.setFreezePanes(0, 0);
      setStatusMsg('Unfroze panes.');
    } else {
      const fr = activeCell.row > 0 ? activeCell.row : 1;
      const fc = activeCell.col;
      store.setFreezePanes(fr, fc);
      setStatusMsg(`Froze ${fr} row(s) and ${fc} column(s).`);
    }
  };

  const selectionSummary = useMemo(() => {
    const norm = normalizeRange(selection);
    const cellsCount = (norm.end.row - norm.start.row + 1) * (norm.end.col - norm.start.col + 1);
    if (cellsCount > 5000) return `${cellsCount.toLocaleString()} cells selected`;
    let sum = 0;
    let numCount = 0;
    for (let r = norm.start.row; r <= norm.end.row; r++) {
      for (let c = norm.start.col; c <= norm.end.col; c++) {
        const evalCell = store.getCell(r, c, sheet.id);
        if (typeof evalCell.evaluated === 'number') {
          sum += evalCell.evaluated;
          numCount++;
        }
      }
    }
    if (numCount <= 1) return `${sheet.rowCount.toLocaleString()} rows × ${sheet.colCount} cols`;
    const avg = sum / numCount;
    return `Count: ${numCount} · Sum: ${Number(sum.toPrecision(12))} · Avg: ${Number(avg.toPrecision(10))}`;
  }, [selection, sheet, snapshot, store]);

  const handleJumpToHit = (hit: SearchHit) => {
    if (hit.sheetId !== sheet.id) store.setActiveSheet(hit.sheetId);
    const addr = { row: hit.row, col: hit.col };
    setActiveCell(addr);
    setSelection({ start: addr, end: addr });
  };

  return (
    <div className="sl-app">
      <Toolbar
        selection={selection}
        formulaDraft={formulaDraft}
        onFormulaDraftChange={setFormulaDraft}
        onCommitFormulaBar={() => store.setCellInput(activeCell.row, activeCell.col, formulaDraft)}
        onCancelFormulaBar={() => {
          const cell = store.getCell(activeCell.row, activeCell.col, sheet.id);
          setFormulaDraft(cell.raw === null ? '' : String(cell.raw));
        }}
        canUndo={store.canUndo()}
        canRedo={store.canRedo()}
        onUndo={() => store.undo()}
        onRedo={() => store.redo()}
        onCopy={handleCopy}
        onCut={handleCut}
        onPaste={handlePaste}
        onInsertRow={() => store.insertRow(activeCell.row)}
        onDeleteRow={() => store.deleteRow(activeCell.row)}
        onInsertCol={() => store.insertCol(activeCell.col)}
        onDeleteCol={() => store.deleteCol(activeCell.col)}
        onHideRow={handleHideRow}
        onHideCol={handleHideCol}
        onUnhideAll={() => { store.unhideRows(); store.unhideColumns(); setStatusMsg('Unhid all rows and columns.'); }}
        hasHidden={sheet.hiddenRows.length > 0 || sheet.hiddenCols.length > 0}
        freezeActive={freezeActive}
        onToggleFreeze={handleToggleFreeze}
        onOpenFind={() => setFindOpen(true)}
        theme={theme}
        onToggleTheme={() => setTheme(t => (t === 'light' ? 'dark' : 'light'))}
      />

      <main className="sl-workspace">
        <VirtualGrid
          store={store}
          sheet={sheet}
          activeCell={activeCell}
          selection={selection}
          onSelect={handleSelect}
          onCopy={handleCopy}
          onCut={handleCut}
          onPaste={handlePaste}
          onOpenFind={() => setFindOpen(true)}
          onContextAction={action => {
            if (action.type === 'insertRow') store.insertRow(action.index);
            else if (action.type === 'deleteRow') store.deleteRow(action.index);
            else if (action.type === 'hideRow') store.hideRows([action.index]);
            else if (action.type === 'unhideRows') store.unhideRows();
            else if (action.type === 'insertCol') store.insertCol(action.index);
            else if (action.type === 'deleteCol') store.deleteCol(action.index);
            else if (action.type === 'hideCol') store.hideColumns([action.index]);
            else if (action.type === 'unhideCols') store.unhideColumns();
          }}
        />
      </main>

      <SheetTabs
        sheets={snapshot.sheets}
        activeSheetId={sheet.id}
        onSelect={id => {
          store.setActiveSheet(id);
          setActiveCell({ row: 0, col: 0 });
          setSelection({ start: { row: 0, col: 0 }, end: { row: 0, col: 0 } });
        }}
        onAdd={() => {
          store.addSheet();
          setActiveCell({ row: 0, col: 0 });
          setSelection({ start: { row: 0, col: 0 }, end: { row: 0, col: 0 } });
        }}
        onRename={(id, name) => {
          if (!store.renameSheet(id, name)) {
            setStatusMsg('Sheet name must be unique and non-empty.');
          }
        }}
        onDelete={id => store.deleteSheet(id)}
        onReorder={(id, idx) => store.reorderSheet(id, idx)}
      />

      <footer className="sl-status-bar">
        <span className="sl-status-dot" aria-hidden="true" />
        <span>{statusMsg}</span>
        <span className="sl-status-right">{selectionSummary}</span>
      </footer>

      {findOpen && (
        <FindReplaceModal
          store={store}
          onJumpToHit={handleJumpToHit}
          onClose={() => setFindOpen(false)}
        />
      )}
    </div>
  );
};
