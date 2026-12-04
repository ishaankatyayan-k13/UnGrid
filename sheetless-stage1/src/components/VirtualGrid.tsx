import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { CellAddress, CellRange, SheetData } from '../model/types';
import {
  colIndexToLetter,
  normalizeRange,
  toggleReferenceAtCursor
} from '../model/address';
import {
  DEFAULT_COL_WIDTH,
  DEFAULT_ROW_HEIGHT,
  WorkbookStore
} from '../model/workbookStore';

const COL_HEADER_HEIGHT = 26;
const ROW_HEADER_WIDTH = 54;

interface VirtualGridProps {
  store: WorkbookStore;
  sheet: SheetData;
  activeCell: CellAddress;
  selection: CellRange;
  onSelect: (active: CellAddress, range: CellRange) => void;
  onCopy: () => void;
  onCut: () => void;
  onPaste: (valuesOnly: boolean) => void;
  onOpenFind: () => void;
  onContextAction: (action: {
    type: 'insertRow' | 'deleteRow' | 'hideRow' | 'unhideRows' | 'insertCol' | 'deleteCol' | 'hideCol' | 'unhideCols';
    index: number;
  }) => void;
}

export const VirtualGrid: React.FC<VirtualGridProps> = ({
  store,
  sheet,
  activeCell,
  selection,
  onSelect,
  onCopy,
  onCut,
  onPaste,
  onOpenFind,
  onContextAction
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const inlineInputRef = useRef<HTMLInputElement>(null);

  const [editing, setEditing] = useState<{ row: number; col: number; value: string } | null>(null);
  const [draggingSel, setDraggingSel] = useState(false);
  const [fillTarget, setFillTarget] = useState<CellRange | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    axis: 'row' | 'col';
    index: number;
  } | null>(null);

  const hiddenRowSet = useMemo(() => new Set(sheet.hiddenRows), [sheet.hiddenRows]);
  const hiddenColSet = useMemo(() => new Set(sheet.hiddenCols), [sheet.hiddenCols]);

  const visibleRows = useMemo(() => {
    const out: number[] = [];
    for (let r = 0; r < sheet.rowCount; r++) {
      if (!hiddenRowSet.has(r)) out.push(r);
    }
    return out;
  }, [sheet.rowCount, hiddenRowSet]);

  const visibleCols = useMemo(() => {
    const out: number[] = [];
    for (let c = 0; c < sheet.colCount; c++) {
      if (!hiddenColSet.has(c)) out.push(c);
    }
    return out;
  }, [sheet.colCount, hiddenColSet]);

  const rowToVisIdx = useMemo(() => {
    const m = new Map<number, number>();
    visibleRows.forEach((r, i) => m.set(r, i));
    return m;
  }, [visibleRows]);

  const colToVisIdx = useMemo(() => {
    const m = new Map<number, number>();
    visibleCols.forEach((c, i) => m.set(c, i));
    return m;
  }, [visibleCols]);

  const rowVirtualizer = useVirtualizer({
    count: visibleRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: idx => sheet.rowHeights[visibleRows[idx]] ?? DEFAULT_ROW_HEIGHT,
    overscan: 8
  });

  const colVirtualizer = useVirtualizer({
    horizontal: true,
    count: visibleCols.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: idx => sheet.colWidths[visibleCols[idx]] ?? DEFAULT_COL_WIDTH,
    overscan: 4
  });

  useEffect(() => {
    rowVirtualizer.measure();
  }, [sheet.rowHeights, sheet.hiddenRows, rowVirtualizer]);

  useEffect(() => {
    colVirtualizer.measure();
  }, [sheet.colWidths, sheet.hiddenCols, colVirtualizer]);

  // Close context menu on outside click
  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [ctxMenu]);

  // Ensure active cell stays visible when navigating via keyboard or Find
  useEffect(() => {
    const vRow = rowToVisIdx.get(activeCell.row);
    const vCol = colToVisIdx.get(activeCell.col);
    if (vRow !== undefined && vRow >= sheet.freezeRows) {
      rowVirtualizer.scrollToIndex(vRow, { align: 'auto' });
    }
    if (vCol !== undefined && vCol >= sheet.freezeCols) {
      colVirtualizer.scrollToIndex(vCol, { align: 'auto' });
    }
  }, [activeCell.row, activeCell.col, rowToVisIdx, colToVisIdx, sheet.freezeRows, sheet.freezeCols, rowVirtualizer, colVirtualizer]);

  const normSel = useMemo(() => normalizeRange(selection), [selection]);
  const normFill = useMemo(() => (fillTarget ? normalizeRange(fillTarget) : null), [fillTarget]);

  const frozenRowCount = Math.min(sheet.freezeRows, visibleRows.length);
  const frozenColCount = Math.min(sheet.freezeCols, visibleCols.length);

  const frozenRowOffsets = useMemo(() => {
    const offsets: number[] = [];
    let top = COL_HEADER_HEIGHT;
    for (let i = 0; i < frozenRowCount; i++) {
      offsets.push(top);
      top += sheet.rowHeights[visibleRows[i]] ?? DEFAULT_ROW_HEIGHT;
    }
    return offsets;
  }, [frozenRowCount, sheet.rowHeights, visibleRows]);

  const frozenColOffsets = useMemo(() => {
    const offsets: number[] = [];
    let left = ROW_HEADER_WIDTH;
    for (let i = 0; i < frozenColCount; i++) {
      offsets.push(left);
      left += sheet.colWidths[visibleCols[i]] ?? DEFAULT_COL_WIDTH;
    }
    return offsets;
  }, [frozenColCount, sheet.colWidths, visibleCols]);

  const vRows = rowVirtualizer.getVirtualItems();
  const vCols = colVirtualizer.getVirtualItems();

  // Combine frozen indices + virtualized non-frozen indices without duplicates
  const renderRowIndices = useMemo(() => {
    const set = new Set<number>();
    for (let i = 0; i < frozenRowCount; i++) set.add(i);
    for (const item of vRows) set.add(item.index);
    return [...set].sort((a, b) => a - b);
  }, [frozenRowCount, vRows]);

  const renderColIndices = useMemo(() => {
    const set = new Set<number>();
    for (let i = 0; i < frozenColCount; i++) set.add(i);
    for (const item of vCols) set.add(item.index);
    return [...set].sort((a, b) => a - b);
  }, [frozenColCount, vCols]);

  const rowVirtualMap = useMemo(() => {
    const m = new Map<number, { start: number; size: number }>();
    for (const item of vRows) m.set(item.index, item);
    return m;
  }, [vRows]);

  const colVirtualMap = useMemo(() => {
    const m = new Map<number, { start: number; size: number }>();
    for (const item of vCols) m.set(item.index, item);
    return m;
  }, [vCols]);

  const startInlineEdit = (row: number, col: number, initial?: string) => {
    const cell = store.getCell(row, col);
    setEditing({
      row,
      col,
      value: initial !== undefined ? initial : cell.raw === null ? '' : String(cell.raw)
    });
    requestAnimationFrame(() => {
      const el = inlineInputRef.current;
      if (el) {
        el.focus();
        if (initial === undefined) el.select();
      }
    });
  };

  const commitInlineEdit = (save: boolean) => {
    if (!editing) return;
    const current = editing;
    setEditing(null);
    if (save) {
      store.setCellInput(current.row, current.col, current.value);
    }
    scrollRef.current?.focus({ preventScroll: true });
  };

  const moveActive = (nextRow: number, nextCol: number, extend: boolean) => {
    const r = Math.max(0, Math.min(sheet.rowCount - 1, nextRow));
    const c = Math.max(0, Math.min(sheet.colCount - 1, nextCol));
    const nextAddr = { row: r, col: c };
    onSelect(nextAddr, extend ? { start: selection.start, end: nextAddr } : { start: nextAddr, end: nextAddr });
  };

  const stepVisible = (dr: number, dc: number, extend: boolean) => {
    const curVR = rowToVisIdx.get(activeCell.row) ?? 0;
    const curVC = colToVisIdx.get(activeCell.col) ?? 0;
    const nextVR = Math.max(0, Math.min(visibleRows.length - 1, curVR + dr));
    const nextVC = Math.max(0, Math.min(visibleCols.length - 1, curVC + dc));
    moveActive(visibleRows[nextVR], visibleCols[nextVC], extend);
  };

  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (editing) return;
    const mod = e.ctrlKey || e.metaKey;

    if (mod && e.key.toLowerCase() === 'c') { e.preventDefault(); onCopy(); return; }
    if (mod && e.key.toLowerCase() === 'x') { e.preventDefault(); onCut(); return; }
    if (mod && e.key.toLowerCase() === 'v') { e.preventDefault(); onPaste(e.shiftKey); return; }
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) store.redo(); else store.undo(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); store.redo(); return; }
    if (mod && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'h')) { e.preventDefault(); onOpenFind(); return; }
    if (mod && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      onSelect(activeCell, {
        start: { row: 0, col: 0 },
        end: { row: sheet.rowCount - 1, col: sheet.colCount - 1 }
      });
      return;
    }

    if (mod && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      const delta = e.key === 'ArrowUp' ? [-1, 0] : e.key === 'ArrowDown' ? [1, 0] : e.key === 'ArrowLeft' ? [0, -1] : [0, 1];
      const jump = store.findJumpTarget(activeCell.row, activeCell.col, delta[0], delta[1]);
      moveActive(jump.row, jump.col, e.shiftKey);
      return;
    }

    if (e.key === 'ArrowUp') { e.preventDefault(); stepVisible(-1, 0, e.shiftKey); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); stepVisible(1, 0, e.shiftKey); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); stepVisible(0, -1, e.shiftKey); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); stepVisible(0, 1, e.shiftKey); return; }
    if (e.key === 'PageUp') { e.preventDefault(); stepVisible(-20, 0, e.shiftKey); return; }
    if (e.key === 'PageDown') { e.preventDefault(); stepVisible(20, 0, e.shiftKey); return; }
    if (e.key === 'Home') {
      e.preventDefault();
      if (mod) moveActive(0, 0, e.shiftKey);
      else moveActive(activeCell.row, 0, e.shiftKey);
      return;
    }
    if (e.key === 'Tab') { e.preventDefault(); stepVisible(0, e.shiftKey ? -1 : 1, false); return; }
    if (e.key === 'Enter') { e.preventDefault(); stepVisible(e.shiftKey ? -1 : 1, 0, false); return; }
    if (e.key === 'F2') { e.preventDefault(); startInlineEdit(activeCell.row, activeCell.col); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); store.clearRange(selection); return; }

    if (e.key.length === 1 && !mod && !e.altKey) {
      e.preventDefault();
      startInlineEdit(activeCell.row, activeCell.col, e.key);
    }
  };

  // Mouse-up cleanup for selection drag & drag-fill handle
  useEffect(() => {
    const onUp = () => {
      if (fillTarget) {
        store.dragFill(selection, fillTarget);
        onSelect(activeCell, normalizeRange(fillTarget));
        setFillTarget(null);
      }
      setDraggingSel(false);
    };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, [fillTarget, selection, store, activeCell, onSelect]);

  const startColResize = (e: React.MouseEvent, col: number) => {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startW = sheet.colWidths[col] ?? DEFAULT_COL_WIDTH;
    const onMove = (ev: MouseEvent) => {
      store.resizeColumn(col, startW + (ev.clientX - startX), false);
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      store.resizeColumn(col, startW + (ev.clientX - startX), true);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startRowResize = (e: React.MouseEvent, row: number) => {
    e.stopPropagation();
    e.preventDefault();
    const startY = e.clientY;
    const startH = sheet.rowHeights[row] ?? DEFAULT_ROW_HEIGHT;
    const onMove = (ev: MouseEvent) => {
      store.resizeRow(row, startH + (ev.clientY - startY), false);
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      store.resizeRow(row, startH + (ev.clientY - startY), true);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const totalWidth = ROW_HEADER_WIDTH + colVirtualizer.getTotalSize();
  const totalHeight = COL_HEADER_HEIGHT + rowVirtualizer.getTotalSize();

  const handleFillEnter = (row: number, col: number) => {
    if (!fillTarget) return;
    // Extend source range along primary axis (vertical or horizontal)
    const dRow = Math.max(normSel.start.row - row, row - normSel.end.row, 0);
    const dCol = Math.max(normSel.start.col - col, col - normSel.end.col, 0);
    if (dRow >= dCol) {
      setFillTarget({
        start: { row: Math.min(normSel.start.row, row), col: normSel.start.col },
        end: { row: Math.max(normSel.end.row, row), col: normSel.end.col }
      });
    } else {
      setFillTarget({
        start: { row: normSel.start.row, col: Math.min(normSel.start.col, col) },
        end: { row: normSel.end.row, col: Math.max(normSel.end.col, col) }
      });
    }
  };

  const renderColHeader = (vIdx: number, left: number) => {
    const col = visibleCols[vIdx];
    const width = sheet.colWidths[col] ?? DEFAULT_COL_WIDTH;
    const selectedCol = col >= normSel.start.col && col <= normSel.end.col;
    const prevCol = vIdx === 0 ? -1 : visibleCols[vIdx - 1];
    const hasHiddenLeft = col - prevCol > 1;
    return (
      <div
        key={`ch-${col}`}
        className={`sl-col-header ${selectedCol ? 'selected' : ''} ${vIdx === frozenColCount - 1 ? 'freeze-edge-x' : ''}`}
        style={{ left, width, height: COL_HEADER_HEIGHT }}
        onClick={e => {
          if (e.shiftKey) {
            onSelect(activeCell, {
              start: { row: 0, col: selection.start.col },
              end: { row: sheet.rowCount - 1, col }
            });
          } else {
            onSelect({ row: 0, col }, { start: { row: 0, col }, end: { row: sheet.rowCount - 1, col } });
          }
        }}
        onContextMenu={e => {
          e.preventDefault();
          setCtxMenu({ x: e.clientX, y: e.clientY, axis: 'col', index: col });
        }}
      >
        {hasHiddenLeft && (
          <button
            type="button"
            className="sl-unhide-pill-x"
            title="Unhide columns"
            onClick={e => { e.stopPropagation(); store.unhideColumns(); }}
          >
            ‖
          </button>
        )}
        <span>{colIndexToLetter(col)}</span>
        <div
          className="sl-resize-x"
          onMouseDown={e => startColResize(e, col)}
          title="Drag to resize column"
        />
      </div>
    );
  };

  const renderRowHeader = (vIdx: number, top: number) => {
    const row = visibleRows[vIdx];
    const height = sheet.rowHeights[row] ?? DEFAULT_ROW_HEIGHT;
    const selectedRow = row >= normSel.start.row && row <= normSel.end.row;
    const prevRow = vIdx === 0 ? -1 : visibleRows[vIdx - 1];
    const hasHiddenAbove = row - prevRow > 1;
    return (
      <div
        key={`rh-${row}`}
        className={`sl-row-header ${selectedRow ? 'selected' : ''} ${vIdx === frozenRowCount - 1 ? 'freeze-edge-y' : ''}`}
        style={{ top, width: ROW_HEADER_WIDTH, height }}
        onClick={e => {
          if (e.shiftKey) {
            onSelect(activeCell, {
              start: { row: selection.start.row, col: 0 },
              end: { row, col: sheet.colCount - 1 }
            });
          } else {
            onSelect({ row, col: 0 }, { start: { row, col: 0 }, end: { row, col: sheet.colCount - 1 } });
          }
        }}
        onContextMenu={e => {
          e.preventDefault();
          setCtxMenu({ x: e.clientX, y: e.clientY, axis: 'row', index: row });
        }}
      >
        {hasHiddenAbove && (
          <button
            type="button"
            className="sl-unhide-pill-y"
            title="Unhide rows"
            onClick={e => { e.stopPropagation(); store.unhideRows(); }}
          >
            =
          </button>
        )}
        <span>{row + 1}</span>
        <div
          className="sl-resize-y"
          onMouseDown={e => startRowResize(e, row)}
          title="Drag to resize row"
        />
      </div>
    );
  };

  const renderDataCell = (rVis: number, cVis: number, top: number, left: number) => {
    const row = visibleRows[rVis];
    const col = visibleCols[cVis];
    const height = sheet.rowHeights[row] ?? DEFAULT_ROW_HEIGHT;
    const width = sheet.colWidths[col] ?? DEFAULT_COL_WIDTH;
    const isActive = activeCell.row === row && activeCell.col === col;
    const inSel =
      row >= normSel.start.row &&
      row <= normSel.end.row &&
      col >= normSel.start.col &&
      col <= normSel.end.col;
    const inFill =
      normFill &&
      row >= normFill.start.row &&
      row <= normFill.end.row &&
      col >= normFill.start.col &&
      col <= normFill.end.col;
    const isSelBottomRight = row === normSel.end.row && col === normSel.end.col;
    const isEditingHere = editing?.row === row && editing?.col === col;

    const cell = store.getCell(row, col);
    const isNum = typeof cell.evaluated === 'number';

    return (
      <div
        key={`c-${row}-${col}`}
        role="gridcell"
        aria-selected={inSel}
        className={[
          'sl-cell',
          isActive ? 'active' : '',
          inSel && !isActive ? 'in-range' : '',
          inFill && !inSel ? 'fill-preview' : '',
          cell.isError ? 'is-error' : '',
          isNum ? 'is-num' : '',
          rVis === frozenRowCount - 1 ? 'freeze-edge-y' : '',
          cVis === frozenColCount - 1 ? 'freeze-edge-x' : ''
        ]
          .filter(Boolean)
          .join(' ')}
        style={{ top, left, width, height }}
        onMouseDown={e => {
          if (e.button !== 0) return;
          if (editing && !isEditingHere) commitInlineEdit(true);
          scrollRef.current?.focus({ preventScroll: true });
          if (e.shiftKey) {
            onSelect(activeCell, { start: selection.start, end: { row, col } });
          } else {
            setDraggingSel(true);
            onSelect({ row, col }, { start: { row, col }, end: { row, col } });
          }
        }}
        onMouseEnter={() => {
          if (draggingSel) {
            onSelect(activeCell, { start: selection.start, end: { row, col } });
          } else if (fillTarget) {
            handleFillEnter(row, col);
          }
        }}
        onDoubleClick={() => startInlineEdit(row, col)}
      >
        {isEditingHere ? (
          <input
            ref={inlineInputRef}
            className="sl-cell-editor"
            value={editing.value}
            onChange={e => setEditing({ ...editing, value: e.target.value })}
            onBlur={() => commitInlineEdit(true)}
            onKeyDown={e => {
              if (e.key === 'F4') {
                e.preventDefault();
                const inp = inlineInputRef.current;
                const pos = inp?.selectionStart ?? editing.value.length;
                const toggled = toggleReferenceAtCursor(editing.value, pos);
                if (toggled) {
                  setEditing({ ...editing, value: toggled.formula });
                  requestAnimationFrame(() => inp?.setSelectionRange(toggled.nextStart, toggled.nextEnd));
                }
              } else if (e.key === 'Enter') {
                e.preventDefault();
                commitInlineEdit(true);
                stepVisible(e.shiftKey ? -1 : 1, 0, false);
              } else if (e.key === 'Tab') {
                e.preventDefault();
                commitInlineEdit(true);
                stepVisible(0, e.shiftKey ? -1 : 1, false);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                commitInlineEdit(false);
              }
            }}
          />
        ) : (
          <span className="sl-cell-text">{cell.display}</span>
        )}

        {isSelBottomRight && !isEditingHere && (
          <div
            className="sl-fill-handle"
            title="Drag to fill values or formulas"
            onMouseDown={e => {
              e.stopPropagation();
              e.preventDefault();
              setFillTarget(normSel);
            }}
          />
        )}
      </div>
    );
  };

  return (
    <div
      ref={scrollRef}
      className="sl-grid-scroll"
      tabIndex={0}
      role="grid"
      aria-label={`${sheet.name} worksheet`}
      aria-rowcount={visibleRows.length}
      aria-colcount={visibleCols.length}
      onKeyDown={handleGridKeyDown}
    >
      <div className="sl-grid-canvas" style={{ width: totalWidth, height: totalHeight }}>
        {/* 1. Normal scrolling cells */}
        {renderRowIndices
          .filter(rVis => rVis >= frozenRowCount)
          .map(rVis => {
            const top = COL_HEADER_HEIGHT + (rowVirtualMap.get(rVis)?.start ?? 0);
            return renderColIndices
              .filter(cVis => cVis >= frozenColCount)
              .map(cVis => {
                const left = ROW_HEADER_WIDTH + (colVirtualMap.get(cVis)?.start ?? 0);
                return renderDataCell(rVis, cVis, top, left);
              });
          })}

        {/* 2. Sticky top band: scrolling column headers + frozen top-row cells */}
        <div className="sl-sticky-top">
          {renderColIndices
            .filter(cVis => cVis >= frozenColCount)
            .map(cVis => renderColHeader(cVis, ROW_HEADER_WIDTH + (colVirtualMap.get(cVis)?.start ?? 0)))}
          {renderRowIndices
            .filter(rVis => rVis < frozenRowCount)
            .map(rVis =>
              renderColIndices
                .filter(cVis => cVis >= frozenColCount)
                .map(cVis =>
                  renderDataCell(rVis, cVis, frozenRowOffsets[rVis], ROW_HEADER_WIDTH + (colVirtualMap.get(cVis)?.start ?? 0))
                )
            )}
        </div>

        {/* 3. Sticky left band: scrolling row headers + frozen left-col cells */}
        <div className="sl-sticky-left">
          {renderRowIndices
            .filter(rVis => rVis >= frozenRowCount)
            .map(rVis => renderRowHeader(rVis, COL_HEADER_HEIGHT + (rowVirtualMap.get(rVis)?.start ?? 0)))}
          {renderColIndices
            .filter(cVis => cVis < frozenColCount)
            .map(cVis =>
              renderRowIndices
                .filter(rVis => rVis >= frozenRowCount)
                .map(rVis =>
                  renderDataCell(rVis, cVis, COL_HEADER_HEIGHT + (rowVirtualMap.get(rVis)?.start ?? 0), frozenColOffsets[cVis])
                )
            )}
        </div>

        {/* 4. Sticky top-left corner: corner button + frozen headers + frozen intersection */}
        <div className="sl-sticky-corner">
          <div
            className="sl-corner"
            style={{ width: ROW_HEADER_WIDTH, height: COL_HEADER_HEIGHT }}
            onClick={() =>
              onSelect(activeCell, {
                start: { row: 0, col: 0 },
                end: { row: sheet.rowCount - 1, col: sheet.colCount - 1 }
              })
            }
            title="Select all cells (Ctrl+A)"
          >
            ◢
          </div>
          {renderColIndices
            .filter(cVis => cVis < frozenColCount)
            .map(cVis => renderColHeader(cVis, frozenColOffsets[cVis]))}
          {renderRowIndices
            .filter(rVis => rVis < frozenRowCount)
            .map(rVis => renderRowHeader(rVis, frozenRowOffsets[rVis]))}
          {renderRowIndices
            .filter(rVis => rVis < frozenRowCount)
            .map(rVis =>
              renderColIndices
                .filter(cVis => cVis < frozenColCount)
                .map(cVis => renderDataCell(rVis, cVis, frozenRowOffsets[rVis], frozenColOffsets[cVis]))
            )}
        </div>
      </div>

      {/* Header context menu */}
      {ctxMenu && (
        <div
          className="sl-context-menu"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onClick={e => e.stopPropagation()}
        >
          {ctxMenu.axis === 'row' ? (
            <>
              <button type="button" onClick={() => { onContextAction({ type: 'insertRow', index: ctxMenu.index }); setCtxMenu(null); }}>Insert row above</button>
              <button type="button" onClick={() => { onContextAction({ type: 'deleteRow', index: ctxMenu.index }); setCtxMenu(null); }}>Delete row</button>
              <button type="button" onClick={() => { onContextAction({ type: 'hideRow', index: ctxMenu.index }); setCtxMenu(null); }}>Hide row</button>
              {sheet.hiddenRows.length > 0 && (
                <button type="button" onClick={() => { onContextAction({ type: 'unhideRows', index: ctxMenu.index }); setCtxMenu(null); }}>Unhide all rows</button>
              )}
            </>
          ) : (
            <>
              <button type="button" onClick={() => { onContextAction({ type: 'insertCol', index: ctxMenu.index }); setCtxMenu(null); }}>Insert column left</button>
              <button type="button" onClick={() => { onContextAction({ type: 'deleteCol', index: ctxMenu.index }); setCtxMenu(null); }}>Delete column</button>
              <button type="button" onClick={() => { onContextAction({ type: 'hideCol', index: ctxMenu.index }); setCtxMenu(null); }}>Hide column</button>
              {sheet.hiddenCols.length > 0 && (
                <button type="button" onClick={() => { onContextAction({ type: 'unhideCols', index: ctxMenu.index }); setCtxMenu(null); }}>Unhide all columns</button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
