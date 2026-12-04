import React, { useEffect, useRef, useState } from 'react';
import { GridCanvas } from './canvas/GridCanvas';
import { getLodTier } from './canvas/renderer';
import {
  COL_HEADER_HEIGHT,
  MAX_ZOOM,
  MIN_ZOOM,
  PRECISION_WARNING_THRESHOLD,
  ROW_HEADER_WIDTH
} from './config/constants';
import { formatCellCoord } from './model/coordinates';
import {
  exportSheetToCsv,
  exportSheetToJson,
  importSheetFromJson
} from './model/serialization';
import { formatSelectionLabel } from './model/selection';
import { clampZoom } from './model/viewport';
import { useSheetStore } from './store/useSheetStore';

const LOG_MIN = Math.log(MIN_ZOOM);
const LOG_MAX = Math.log(MAX_ZOOM);
const zoomToSlider = (z: number) => (Math.log(clampZoom(z)) - LOG_MIN) / (LOG_MAX - LOG_MIN);
const sliderToZoom = (t: number) => Math.exp(LOG_MIN + t * (LOG_MAX - LOG_MIN));

export const App: React.FC = () => {
  const zoomAnimRef = useRef({
    active: false,
    targetZoom: 1,
    anchorX: 300,
    anchorY: 200
  });
  const viewportSizeRef = useRef({ width: 1200, height: 700 });

  const sheet = useSheetStore(s => s.sheet);
  const history = useSheetStore(s => s.history);
  const viewport = useSheetStore(s => s.viewport);
  const activeCell = useSheetStore(s => s.activeCell);
  const selectionAreas = useSheetStore(s => s.selectionAreas);
  const pendingDelete = useSheetStore(s => s.pendingDelete);
  const statusText = useSheetStore(s => s.statusText);
  const theme = useSheetStore(s => s.theme);
  const renderTick = useSheetStore(s => s.renderTick);

  const zoomAt = useSheetStore(s => s.zoomAt);
  const goToOrigin = useSheetStore(s => s.goToOrigin);
  const setCellValueDirect = useSheetStore(s => s.setCellValueDirect);
  const requestClearSelection = useSheetStore(s => s.requestClearSelection);
  const confirmPendingDelete = useSheetStore(s => s.confirmPendingDelete);
  const cancelPendingDelete = useSheetStore(s => s.cancelPendingDelete);
  const undo = useSheetStore(s => s.undo);
  const redo = useSheetStore(s => s.redo);
  const loadSheet = useSheetStore(s => s.loadSheet);
  const resetDemo = useSheetStore(s => s.resetDemo);
  const toggleTheme = useSheetStore(s => s.toggleTheme);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function downloadFile(content: string, filename: string, type: string) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  const activeRecord = sheet.getCell(activeCell.row, activeCell.col);
  const activeRawStr = activeRecord ? String(activeRecord.formula ?? activeRecord.value) : '';
  const [barValue, setBarValue] = useState(activeRawStr);

  useEffect(() => {
    setBarValue(activeRawStr);
  }, [activeCell.row, activeCell.col, activeRawStr, renderTick]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const centerAnchor = () => ({
    ax: Math.max(80, (viewportSizeRef.current.width - ROW_HEADER_WIDTH) / 2),
    ay: Math.max(80, (viewportSizeRef.current.height - COL_HEADER_HEIGHT) / 2)
  });

  const animateCenterZoom = (nextZoom: number) => {
    const { ax, ay } = centerAnchor();
    const clamped = clampZoom(nextZoom);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      zoomAnimRef.current.active = false;
      zoomAt(clamped, ax, ay);
    } else {
      zoomAnimRef.current = { active: true, targetZoom: clamped, anchorX: ax, anchorY: ay };
    }
  };

  const lod = getLodTier(viewport.zoom);
  const zoomPct = Math.round(viewport.zoom * 100);
  const selectionLabel = formatSelectionLabel(activeCell, selectionAreas);
  const nearPrecisionLimit =
    Math.abs(viewport.offsetX / viewport.zoom) > PRECISION_WARNING_THRESHOLD ||
    Math.abs(viewport.offsetY / viewport.zoom) > PRECISION_WARNING_THRESHOLD;

  return (
    <div className="inf-shell">
      <header className="inf-topbar">
        <div className="inf-toolbar">
          <div className="inf-brand">
            <span className="inf-logo" aria-hidden="true">∞</span>
            <div>
              <strong>Sheetless</strong>
              <small>Infinite Canvas · Stage 2</small>
            </div>
          </div>

          <div className="inf-controls">
            <button type="button" onClick={undo} disabled={!history.canUndo} title="Undo (Ctrl+Z)">
              ↶ Undo
            </button>
            <button type="button" onClick={redo} disabled={!history.canRedo} title="Redo (Ctrl+Y)">
              ↷ Redo
            </button>
            <button
              type="button"
              onClick={() => requestClearSelection()}
              title="Clear selected cells (Delete)"
            >
              ⌫ Clear
            </button>

            <span className="inf-vsep" aria-hidden="true" />

            <button
              type="button"
              onClick={() => downloadFile(exportSheetToJson(sheet), 'sheetless-infinite.json', 'application/json')}
              title="Download compact JSON save file (filled cells only)"
            >
              ↓ Save .json
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Open a saved .json file"
            >
              ↑ Open
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  const csv = exportSheetToCsv(sheet);
                  if (!csv) return;
                  downloadFile(csv, 'sheetless-export.csv', 'text/csv;charset=utf-8');
                } catch (err) {
                  alert((err as Error).message);
                }
              }}
              title="Export filled range to CSV (formula-injection sanitized)"
            >
              ↓ CSV
            </button>
            <button type="button" onClick={resetDemo} title="Reset to starter sheet">
              ↺ Reset
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={async e => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  const text = await f.text();
                  const nextSheet = importSheetFromJson(text);
                  loadSheet(nextSheet, `Loaded ${f.name} (${nextSheet.size.toLocaleString()} cells)`);
                } catch (err) {
                  alert((err as Error).message);
                }
              }}
            />

            <span className="inf-vsep" aria-hidden="true" />

            <button
              type="button"
              onClick={() => {
                zoomAnimRef.current.active = false;
                goToOrigin();
              }}
              title="Pan back to origin cell A0 (0,0)"
            >
              ⌖ Origin (0,0)
            </button>

            <div className="inf-zoom-group" aria-label="Zoom controls">
              <button
                type="button"
                onClick={() => animateCenterZoom(viewport.zoom / 1.35)}
                title="Zoom out (Ctrl+-)"
                aria-label="Zoom out"
              >
                −
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={zoomToSlider(viewport.zoom)}
                onChange={e => {
                  zoomAnimRef.current.active = false;
                  const { ax, ay } = centerAnchor();
                  zoomAt(sliderToZoom(Number(e.target.value)), ax, ay);
                }}
                aria-label="Zoom level"
              />
              <button
                type="button"
                onClick={() => animateCenterZoom(viewport.zoom * 1.35)}
                title="Zoom in (Ctrl+=)"
                aria-label="Zoom in"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => animateCenterZoom(1)}
                title="Reset zoom to 100% (Ctrl+0)"
              >
                100%
              </button>
            </div>

            <button type="button" onClick={toggleTheme} title="Toggle light / dark theme">
              {theme === 'light' ? '◐ Dark' : '☀ Light'}
            </button>
          </div>
        </div>

        <div className="inf-value-bar">
          <output className="inf-name-box" aria-label="Active selection">
            {selectionLabel}
          </output>
          <span className="inf-fx" aria-hidden="true">fx</span>
          <input
            className="inf-formula-input"
            value={barValue}
            onChange={e => setBarValue(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                setCellValueDirect(activeCell.row, activeCell.col, barValue);
                (document.querySelector('.inf-canvas') as HTMLElement)?.focus();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setBarValue(activeRawStr);
                (document.querySelector('.inf-canvas') as HTMLElement)?.focus();
              }
            }}
            placeholder="Click any cell and type to edit · F2 to edit existing · Ctrl+Click for multi-select"
            aria-label="Cell value input"
          />
        </div>
      </header>

      <main className="inf-stage">
        <GridCanvas zoomAnimRef={zoomAnimRef} viewportSizeRef={viewportSizeRef} />
      </main>

      {/* Visually hidden screen-reader announcement for selected cell */}
      <div className="inf-sr-only" aria-live="polite">
        {`Selected ${formatCellCoord(activeCell.row, activeCell.col)}, row ${activeCell.row} column ${activeCell.col}, ${
          activeRecord ? `value ${String(activeRecord.value)}` : 'empty'
        }`}
      </div>

      <footer className="inf-status">
        <span className="inf-dot" aria-hidden="true" />
        <span>{statusText}</span>
        <span className="inf-sep">|</span>
        <span>
          Active:{' '}
          <strong>
            {`${formatCellCoord(activeCell.row, activeCell.col)} (${activeCell.row}, ${activeCell.col})`}
          </strong>
        </span>
        <span className="inf-sep">|</span>
        <span>
          Zoom: <strong>{zoomPct}%</strong> ({lod})
        </span>
        <span className="inf-sep">|</span>
        <span>
          Sparse store: <strong>{sheet.size.toLocaleString()}</strong> cells ·{' '}
          <strong>{sheet.tileCount}</strong> tiles
        </span>
        {nearPrecisionLimit && (
          <span className="inf-warn">
            ⚠ Extreme distance (&gt;10¹¹ px): floating-point precision may degrade near 2⁵³
          </span>
        )}
      </footer>

      {pendingDelete && (
        <div className="inf-modal-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="delTitle">
          <div className="inf-modal">
            <h2 id="delTitle">Clear large selection?</h2>
            <p>
              This will clear <strong>{pendingDelete.affectedCells.toLocaleString()}</strong> non-empty{' '}
              cell{pendingDelete.affectedCells === 1 ? '' : 's'}
              {pendingDelete.isInfiniteSpan ? ' across the selected infinite rows/columns' : ''}. You can still
              undo this action with Ctrl+Z.
            </p>
            <div className="inf-modal-actions">
              <button type="button" onClick={cancelPendingDelete}>Cancel</button>
              <button type="button" className="inf-danger-btn" onClick={confirmPendingDelete} autoFocus>
                Clear {pendingDelete.affectedCells.toLocaleString()} cells
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
