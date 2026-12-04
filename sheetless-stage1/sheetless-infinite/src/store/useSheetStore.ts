import { create } from 'zustand';
import {
  BASE_CELL_HEIGHT,
  BASE_CELL_WIDTH,
  COL_HEADER_HEIGHT,
  ROW_HEADER_WIDTH
} from '../config/constants';
import { parseCellInput } from '../model/cellInput';
import { formatCellCoord } from '../model/coordinates';
import { CommandHistory, type CellPatch } from '../model/history';
import {
  collectSelectedNonEmptyCells,
  getSelectionSlotCount,
  type SelectionArea
} from '../model/selection';
import {
  exportSheetToJson,
  importSheetFromJson
} from '../model/serialization';
import {
  createStarterSparseSheet,
  SparseSheet
} from '../model/sparseSheet';
import {
  type CellCoord,
  type ViewportTransform,
  zoomAtPoint
} from '../model/viewport';

export interface EditingState {
  row: number;
  col: number;
  value: string;
}

export interface PendingDeleteConfirm {
  affectedCells: number;
  isInfiniteSpan: boolean;
}

export interface SheetStoreState {
  sheet: SparseSheet;
  history: CommandHistory;
  viewport: ViewportTransform;
  activeCell: CellCoord;
  selectionAreas: SelectionArea[];
  hoveredCell: CellCoord | null;
  editing: EditingState | null;
  pendingDelete: PendingDeleteConfirm | null;
  theme: 'light' | 'dark';
  statusText: string;
  renderTick: number;

  setViewport: (vp: ViewportTransform) => void;
  panBy: (dx: number, dy: number) => void;
  zoomAt: (nextZoom: number, anchorX: number, anchorY: number) => void;
  goToOrigin: () => void;
  setHoveredCell: (cell: CellCoord | null) => void;
  setSelection: (active: CellCoord, areas: SelectionArea[]) => void;
  appendSelectionArea: (active: CellCoord, area: SelectionArea) => void;
  updateLatestArea: (area: SelectionArea, nextActive?: CellCoord) => void;
  moveActiveCell: (
    dRow: number,
    dCol: number,
    extend: boolean,
    viewportWidth: number,
    viewportHeight: number
  ) => void;
  startEditing: (
    row: number,
    col: number,
    initialValue?: string,
    viewportWidth?: number,
    viewportHeight?: number
  ) => void;
  setEditingValue: (value: string) => void;
  commitEditing: (save: boolean) => void;
  setCellValueDirect: (row: number, col: number, raw: string) => void;
  requestClearSelection: (force?: boolean) => void;
  confirmPendingDelete: () => void;
  cancelPendingDelete: () => void;
  undo: () => void;
  redo: () => void;
  loadSheet: (sheet: SparseSheet, status?: string) => void;
  resetDemo: () => void;
  toggleTheme: () => void;
}

const AUTOSAVE_KEY = 'sheetless-infinite-autosave-v1';

function loadInitialSheet(): SparseSheet {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(AUTOSAVE_KEY);
      if (saved) return importSheetFromJson(saved);
    }
  } catch { /* fall back to starter sheet */ }
  return createStarterSparseSheet();
}

function saveAutosave(sheet: SparseSheet): void {
  try {
    if (typeof localStorage !== 'undefined' && sheet.size <= 50_000) {
      localStorage.setItem(AUTOSAVE_KEY, exportSheetToJson(sheet));
    }
  } catch { /* ignore quota or private browsing errors */ }
}

const INITIAL_VIEWPORT: ViewportTransform = {
  offsetX: 250,
  offsetY: 130,
  zoom: 1
};

const LARGE_DELETE_SLOT_THRESHOLD = 500;
const LARGE_DELETE_CELL_THRESHOLD = 25;

function ensureCellVisible(
  vp: ViewportTransform,
  cell: CellCoord,
  canvasWidth: number,
  canvasHeight: number
): ViewportTransform {
  const gridW = Math.max(100, canvasWidth - ROW_HEADER_WIDTH);
  const gridH = Math.max(80, canvasHeight - COL_HEADER_HEIGHT);
  const cellW = BASE_CELL_WIDTH * vp.zoom;
  const cellH = BASE_CELL_HEIGHT * vp.zoom;

  const left = cell.col * cellW + vp.offsetX;
  const right = left + cellW;
  const top = cell.row * cellH + vp.offsetY;
  const bottom = top + cellH;

  let offsetX = vp.offsetX;
  let offsetY = vp.offsetY;
  if (left < 0) offsetX -= left;
  else if (right > gridW) offsetX -= right - gridW;
  if (top < 0) offsetY -= top;
  else if (bottom > gridH) offsetY -= bottom - gridH;

  return offsetX === vp.offsetX && offsetY === vp.offsetY
    ? vp
    : { ...vp, offsetX, offsetY };
}

export const useSheetStore = create<SheetStoreState>((set, get) => ({
  sheet: loadInitialSheet(),
  history: new CommandHistory(),
  viewport: INITIAL_VIEWPORT,
  activeCell: { row: 0, col: 0 },
  selectionAreas: [{ kind: 'range', start: { row: 0, col: 0 }, end: { row: 0, col: 0 } }],
  hoveredCell: null,
  editing: null,
  pendingDelete: null,
  theme: 'light',
  statusText: 'Ready',
  renderTick: 0,

  setViewport: (viewport) => set({ viewport }),

  panBy: (dx, dy) =>
    set((s) => ({
      viewport: {
        ...s.viewport,
        offsetX: s.viewport.offsetX + dx,
        offsetY: s.viewport.offsetY + dy
      }
    })),

  zoomAt: (nextZoom, anchorX, anchorY) =>
    set((s) => ({
      viewport: zoomAtPoint(s.viewport, nextZoom, anchorX, anchorY)
    })),

  goToOrigin: () =>
    set({
      viewport: INITIAL_VIEWPORT,
      activeCell: { row: 0, col: 0 },
      selectionAreas: [{ kind: 'range', start: { row: 0, col: 0 }, end: { row: 0, col: 0 } }]
    }),

  setHoveredCell: (hoveredCell) => set({ hoveredCell }),

  setSelection: (activeCell, selectionAreas) =>
    set((s) => ({
      activeCell,
      selectionAreas,
      renderTick: s.renderTick + 1
    })),

  appendSelectionArea: (activeCell, area) =>
    set((s) => ({
      activeCell,
      selectionAreas: [...s.selectionAreas, area],
      renderTick: s.renderTick + 1
    })),

  updateLatestArea: (area, nextActive) =>
    set((s) => {
      const areas = s.selectionAreas.slice();
      if (areas.length === 0) areas.push(area);
      else areas[areas.length - 1] = area;
      return {
        selectionAreas: areas,
        activeCell: nextActive ?? s.activeCell,
        renderTick: s.renderTick + 1
      };
    }),

  moveActiveCell: (dRow, dCol, extend, viewportWidth, viewportHeight) =>
    set((s) => {
      const next: CellCoord = {
        row: s.activeCell.row + dRow,
        col: s.activeCell.col + dCol
      };
      let areas: SelectionArea[];
      if (extend) {
        const copy = s.selectionAreas.slice();
        const last = copy[copy.length - 1];
        if (last && last.kind === 'range') {
          copy[copy.length - 1] = { kind: 'range', start: last.start, end: next };
        } else {
          copy.push({ kind: 'range', start: s.activeCell, end: next });
        }
        areas = copy;
      } else {
        areas = [{ kind: 'range', start: next, end: next }];
      }

      return {
        activeCell: next,
        selectionAreas: areas,
        viewport: ensureCellVisible(s.viewport, next, viewportWidth, viewportHeight),
        renderTick: s.renderTick + 1
      };
    }),

  startEditing: (row, col, initialValue, viewportWidth, viewportHeight) =>
    set((s) => {
      const existing = s.sheet.getCell(row, col);
      const val =
        initialValue !== undefined
          ? initialValue
          : existing
          ? String(existing.formula ?? existing.value)
          : '';
      const nextVp =
        viewportWidth && viewportHeight
          ? ensureCellVisible(s.viewport, { row, col }, viewportWidth, viewportHeight)
          : s.viewport;
      return {
        activeCell: { row, col },
        viewport: nextVp,
        editing: { row, col, value: val },
        renderTick: s.renderTick + 1
      };
    }),

  setEditingValue: (value) =>
    set((s) => (s.editing ? { editing: { ...s.editing, value } } : {})),

  commitEditing: (save) => {
    const s = get();
    if (!s.editing) return;
    const { row, col, value } = s.editing;
    set({ editing: null });
    if (save) {
      s.setCellValueDirect(row, col, value);
    }
  },

  setCellValueDirect: (row, col, raw) => {
    const s = get();
    const before = s.sheet.getCell(row, col);
    const after = parseCellInput(raw, before?.color) ?? undefined;
    const applied = s.history.apply(s.sheet, `Edit ${formatCellCoord(row, col)}`, [
      { row, col, before, after }
    ]);
    if (applied) {
      saveAutosave(s.sheet);
      set({
        statusText: after
          ? `Updated ${formatCellCoord(row, col)}`
          : `Cleared ${formatCellCoord(row, col)}`,
        renderTick: s.renderTick + 1
      });
    }
  },

  requestClearSelection: (force = false) => {
    const s = get();
    const nonEmpty = collectSelectedNonEmptyCells(s.sheet, s.selectionAreas);
    if (nonEmpty.length === 0) {
      set({ statusText: 'Selection is already empty.' });
      return;
    }

    const slots = getSelectionSlotCount(s.selectionAreas);
    if (
      !force &&
      slots > LARGE_DELETE_SLOT_THRESHOLD &&
      nonEmpty.length >= LARGE_DELETE_CELL_THRESHOLD
    ) {
      set({
        pendingDelete: {
          affectedCells: nonEmpty.length,
          isInfiniteSpan: !Number.isFinite(slots)
        }
      });
      return;
    }

    const patches: CellPatch[] = nonEmpty.map((item) => ({
      row: item.row,
      col: item.col,
      before: item.record,
      after: undefined
    }));
    s.history.apply(s.sheet, `Clear ${patches.length} cell(s)`, patches);
    saveAutosave(s.sheet);
    set({
      pendingDelete: null,
      statusText: `Cleared ${patches.length} cell${patches.length === 1 ? '' : 's'} (0 bytes in empty tiles).`,
      renderTick: s.renderTick + 1
    });
  },

  confirmPendingDelete: () => {
    get().requestClearSelection(true);
  },

  cancelPendingDelete: () => set({ pendingDelete: null }),

  undo: () => {
    const s = get();
    const cmd = s.history.undo(s.sheet);
    if (!cmd) return;
    saveAutosave(s.sheet);
    set({
      editing: null,
      statusText: `Undo: ${cmd.label}`,
      renderTick: s.renderTick + 1
    });
  },

  redo: () => {
    const s = get();
    const cmd = s.history.redo(s.sheet);
    if (!cmd) return;
    saveAutosave(s.sheet);
    set({
      editing: null,
      statusText: `Redo: ${cmd.label}`,
      renderTick: s.renderTick + 1
    });
  },

  loadSheet: (sheet, status = 'Loaded file.') => {
    saveAutosave(sheet);
    set((s) => ({
      sheet,
      history: new CommandHistory(),
      viewport: INITIAL_VIEWPORT,
      activeCell: { row: 0, col: 0 },
      selectionAreas: [{ kind: 'range', start: { row: 0, col: 0 }, end: { row: 0, col: 0 } }],
      editing: null,
      pendingDelete: null,
      statusText: status,
      renderTick: s.renderTick + 1
    }));
  },

  resetDemo: () => {
    const fresh = createStarterSparseSheet();
    saveAutosave(fresh);
    set((s) => ({
      sheet: fresh,
      history: new CommandHistory(),
      viewport: INITIAL_VIEWPORT,
      activeCell: { row: 0, col: 0 },
      selectionAreas: [{ kind: 'range', start: { row: 0, col: 0 }, end: { row: 0, col: 0 } }],
      editing: null,
      pendingDelete: null,
      statusText: 'Reset to starter sheet.',
      renderTick: s.renderTick + 1
    }));
  },

  toggleTheme: () =>
    set((s) => ({
      theme: s.theme === 'light' ? 'dark' : 'light',
      renderTick: s.renderTick + 1
    }))
}));
