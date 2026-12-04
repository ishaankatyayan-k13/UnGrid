import React, { useEffect, useRef } from 'react';
import {
  BASE_CELL_HEIGHT,
  BASE_CELL_WIDTH,
  COL_HEADER_HEIGHT,
  MAX_ZOOM,
  MIN_ZOOM,
  ROW_HEADER_WIDTH
} from '../config/constants';
import {
  cellToScreenRect,
  clampZoom,
  screenToCell
} from '../model/viewport';
import { useSheetStore } from '../store/useSheetStore';
import { getLodTier, renderInfiniteGrid } from './renderer';

interface GridCanvasProps {
  zoomAnimRef: React.MutableRefObject<{
    active: boolean;
    targetZoom: number;
    anchorX: number;
    anchorY: number;
  }>;
  viewportSizeRef: React.MutableRefObject<{ width: number; height: number }>;
}

type DragMode =
  | { kind: 'pan'; lastX: number; lastY: number }
  | { kind: 'range'; anchorRow: number; anchorCol: number }
  | { kind: 'rows'; anchorRow: number }
  | { kind: 'cols'; anchorCol: number }
  | null;

export const GridCanvas: React.FC<GridCanvasProps> = ({
  zoomAnimRef,
  viewportSizeRef
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const editorRef = useRef<HTMLInputElement>(null);
  const spaceDownRef = useRef(false);
  const dragModeRef = useRef<DragMode>(null);
  const touchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);

  const sheet = useSheetStore(s => s.sheet);
  const viewport = useSheetStore(s => s.viewport);
  const activeCell = useSheetStore(s => s.activeCell);
  const selectionAreas = useSheetStore(s => s.selectionAreas);
  const hoveredCell = useSheetStore(s => s.hoveredCell);
  const editing = useSheetStore(s => s.editing);
  const theme = useSheetStore(s => s.theme);
  const renderTick = useSheetStore(s => s.renderTick);

  const panBy = useSheetStore(s => s.panBy);
  const zoomAt = useSheetStore(s => s.zoomAt);
  const setHoveredCell = useSheetStore(s => s.setHoveredCell);
  const setSelection = useSheetStore(s => s.setSelection);
  const appendSelectionArea = useSheetStore(s => s.appendSelectionArea);
  const updateLatestArea = useSheetStore(s => s.updateLatestArea);
  const moveActiveCell = useSheetStore(s => s.moveActiveCell);
  const startEditing = useSheetStore(s => s.startEditing);
  const setEditingValue = useSheetStore(s => s.setEditingValue);
  const commitEditing = useSheetStore(s => s.commitEditing);
  const requestClearSelection = useSheetStore(s => s.requestClearSelection);
  const undo = useSheetStore(s => s.undo);
  const redo = useSheetStore(s => s.redo);

  function triggerSmoothZoom(nextTarget: number, anchorX: number, anchorY: number) {
    const clamped = clampZoom(nextTarget);
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      zoomAnimRef.current.active = false;
      zoomAt(clamped, anchorX, anchorY);
      return;
    }
    zoomAnimRef.current = {
      active: true,
      targetZoom: clamped,
      anchorX,
      anchorY
    };
  }

  // Focus inline editor whenever editing starts
  useEffect(() => {
    if (!editing) return;
    requestAnimationFrame(() => {
      const inp = editorRef.current;
      if (inp) {
        inp.focus();
        // Place caret at end if started via typing, otherwise select all for F2/dblclick
        if (inp.value.length <= 1) {
          inp.setSelectionRange(inp.value.length, inp.value.length);
        } else {
          inp.select();
        }
      }
    });
  }, [editing?.row, editing?.col]);

  // Global Space key tracking for Space+Drag pan
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.code === 'Space') {
        spaceDownRef.current = true;
        if (canvasRef.current) canvasRef.current.style.cursor = 'grab';
        e.preventDefault();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceDownRef.current = false;
        if (canvasRef.current && !dragModeRef.current) {
          canvasRef.current.style.cursor = 'cell';
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Non-passive wheel listener for smooth pan + Ctrl/Cmd/Pinch zoom
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const gx = e.clientX - rect.left - ROW_HEADER_WIDTH;
      const gy = e.clientY - rect.top - COL_HEADER_HEIGHT;

      if (e.ctrlKey || e.metaKey) {
        const base = zoomAnimRef.current.active
          ? zoomAnimRef.current.targetZoom
          : useSheetStore.getState().viewport.zoom;
        const factor = Math.exp(-e.deltaY * 0.008);
        const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, base * factor));
        triggerSmoothZoom(next, Math.max(0, gx), Math.max(0, gy));
      } else {
        zoomAnimRef.current.active = false;
        panBy(-e.deltaX, -e.deltaY);
      }
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [panBy, zoomAnimRef]);

  // HiDPI Canvas + requestAnimationFrame loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const updateCanvasSize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const width = parent.clientWidth;
      const height = parent.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      viewportSizeRef.current = { width, height };
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    updateCanvasSize();
    const ro = new ResizeObserver(updateCanvasSize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    let rafId = 0;
    const frame = () => {
      const anim = zoomAnimRef.current;
      if (anim.active) {
        const cur = useSheetStore.getState().viewport.zoom;
        const diff = anim.targetZoom - cur;
        if (Math.abs(diff) < Math.max(0.0005, cur * 0.004)) {
          zoomAt(anim.targetZoom, anim.anchorX, anim.anchorY);
          anim.active = false;
        } else {
          zoomAt(cur + diff * 0.28, anim.anchorX, anim.anchorY);
        }
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
        const dpr = window.devicePixelRatio || 1;
        const { width, height } = viewportSizeRef.current;
        const state = useSheetStore.getState();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderInfiniteGrid(
          ctx,
          width,
          height,
          state.sheet,
          state.viewport,
          state.activeCell,
          state.selectionAreas,
          state.hoveredCell,
          state.theme
        );
      }
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [sheet, viewport, activeCell, selectionAreas, hoveredCell, theme, renderTick, zoomAt, zoomAnimRef, viewportSizeRef]);

  const toGridCoords = (clientX: number, clientY: number) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      gx: clientX - rect.left - ROW_HEADER_WIDTH,
      gy: clientY - rect.top - COL_HEADER_HEIGHT
    };
  };

  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (editing || useSheetStore.getState().pendingDelete) return;
    const mod = e.ctrlKey || e.metaKey;
    const { width, height } = viewportSizeRef.current;
    const cx = Math.max(100, (width - ROW_HEADER_WIDTH) / 2);
    const cy = Math.max(100, (height - COL_HEADER_HEIGHT) / 2);
    const curZoom = useSheetStore.getState().viewport.zoom;

    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
      return;
    }
    if (mod && (e.key === '=' || e.key === '+')) {
      e.preventDefault();
      triggerSmoothZoom(curZoom * 1.25, cx, cy);
      return;
    }
    if (mod && (e.key === '-' || e.key === '_')) {
      e.preventDefault();
      triggerSmoothZoom(curZoom / 1.25, cx, cy);
      return;
    }
    if (mod && e.key === '0') {
      e.preventDefault();
      triggerSmoothZoom(1, cx, cy);
      return;
    }

    if (e.key === 'ArrowUp') { e.preventDefault(); moveActiveCell(-1, 0, e.shiftKey, width, height); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); moveActiveCell(1, 0, e.shiftKey, width, height); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); moveActiveCell(0, -1, e.shiftKey, width, height); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); moveActiveCell(0, 1, e.shiftKey, width, height); return; }
    if (e.key === 'PageUp') { e.preventDefault(); moveActiveCell(-20, 0, e.shiftKey, width, height); return; }
    if (e.key === 'PageDown') { e.preventDefault(); moveActiveCell(20, 0, e.shiftKey, width, height); return; }
    if (e.key === 'Enter') { e.preventDefault(); moveActiveCell(e.shiftKey ? -1 : 1, 0, false, width, height); return; }
    if (e.key === 'Tab') { e.preventDefault(); moveActiveCell(0, e.shiftKey ? -1 : 1, false, width, height); return; }
    if (e.key === 'F2') {
      e.preventDefault();
      startEditing(activeCell.row, activeCell.col, undefined, width, height);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      requestClearSelection();
      return;
    }

    // Typing any printable character starts editing right in the active cell
    if (e.key.length === 1 && !mod && !e.altKey && e.code !== 'Space') {
      e.preventDefault();
      startEditing(activeCell.row, activeCell.col, e.key, width, height);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    canvasRef.current?.focus({ preventScroll: true });
    canvasRef.current?.setPointerCapture(e.pointerId);
    touchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (editing) commitEditing(true);

    if (e.pointerType === 'touch') {
      if (touchesRef.current.size === 2) {
        const pts = [...touchesRef.current.values()];
        pinchDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        dragModeRef.current = null;
      } else if (touchesRef.current.size === 1) {
        dragModeRef.current = { kind: 'pan', lastX: e.clientX, lastY: e.clientY };
      }
      return;
    }

    if (e.button === 1 || (e.button === 0 && spaceDownRef.current)) {
      e.preventDefault();
      zoomAnimRef.current.active = false;
      dragModeRef.current = { kind: 'pan', lastX: e.clientX, lastY: e.clientY };
      if (canvasRef.current) canvasRef.current.style.cursor = 'grabbing';
      return;
    }

    if (e.button !== 0) return;

    const { gx, gy } = toGridCoords(e.clientX, e.clientY);
    const vp = useSheetStore.getState().viewport;
    const mod = e.ctrlKey || e.metaKey;

    // Corner cell (0,0) click -> pan/select origin
    if (gx < 0 && gy < 0) {
      setSelection({ row: 0, col: 0 }, [{ kind: 'range', start: { row: 0, col: 0 }, end: { row: 0, col: 0 } }]);
      return;
    }

    // Column header click -> select whole infinite column
    if (gy < 0 && gx >= 0) {
      const { col } = screenToCell(gx, 0, vp);
      const area = { kind: 'cols' as const, startCol: col, endCol: col };
      dragModeRef.current = { kind: 'cols', anchorCol: col };
      if (mod) appendSelectionArea({ row: activeCell.row, col }, area);
      else setSelection({ row: 0, col }, [area]);
      return;
    }

    // Row header click -> select whole infinite row
    if (gx < 0 && gy >= 0) {
      const { row } = screenToCell(0, gy, vp);
      const area = { kind: 'rows' as const, startRow: row, endRow: row };
      dragModeRef.current = { kind: 'rows', anchorRow: row };
      if (mod) appendSelectionArea({ row, col: activeCell.col }, area);
      else setSelection({ row, col: 0 }, [area]);
      return;
    }

    // Grid cell click
    const cell = screenToCell(gx, gy, vp);
    if (e.shiftKey && selectionAreas.length > 0) {
      const last = selectionAreas[selectionAreas.length - 1];
      const start = last.kind === 'range' ? last.start : activeCell;
      updateLatestArea({ kind: 'range', start, end: cell }, activeCell);
      dragModeRef.current = { kind: 'range', anchorRow: start.row, anchorCol: start.col };
    } else if (mod) {
      appendSelectionArea(cell, { kind: 'range', start: cell, end: cell });
      dragModeRef.current = { kind: 'range', anchorRow: cell.row, anchorCol: cell.col };
    } else {
      setSelection(cell, [{ kind: 'range', start: cell, end: cell }]);
      dragModeRef.current = { kind: 'range', anchorRow: cell.row, anchorCol: cell.col };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (touchesRef.current.has(e.pointerId)) {
      touchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (e.pointerType === 'touch' && touchesRef.current.size === 2) {
      const pts = [...touchesRef.current.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (pinchDistRef.current && pinchDistRef.current > 0) {
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const { gx, gy } = toGridCoords(midX, midY);
        const curZoom = useSheetStore.getState().viewport.zoom;
        zoomAnimRef.current.active = false;
        zoomAt(curZoom * (dist / pinchDistRef.current), gx, gy);
      }
      pinchDistRef.current = dist;
      return;
    }

    const mode = dragModeRef.current;
    if (mode?.kind === 'pan') {
      const dx = e.clientX - mode.lastX;
      const dy = e.clientY - mode.lastY;
      dragModeRef.current = { kind: 'pan', lastX: e.clientX, lastY: e.clientY };
      panBy(dx, dy);
      return;
    }

    const { gx, gy } = toGridCoords(e.clientX, e.clientY);
    const vp = useSheetStore.getState().viewport;

    if (mode?.kind === 'range') {
      const cell = screenToCell(Math.max(0, gx), Math.max(0, gy), vp);
      updateLatestArea({
        kind: 'range',
        start: { row: mode.anchorRow, col: mode.anchorCol },
        end: cell
      });
      return;
    }
    if (mode?.kind === 'cols') {
      const { col } = screenToCell(Math.max(0, gx), 0, vp);
      updateLatestArea({ kind: 'cols', startCol: mode.anchorCol, endCol: col });
      return;
    }
    if (mode?.kind === 'rows') {
      const { row } = screenToCell(0, Math.max(0, gy), vp);
      updateLatestArea({ kind: 'rows', startRow: mode.anchorRow, endRow: row });
      return;
    }

    if (gx >= 0 && gy >= 0) {
      setHoveredCell(screenToCell(gx, gy, vp));
    } else {
      setHoveredCell(null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    touchesRef.current.delete(e.pointerId);
    if (touchesRef.current.size < 2) pinchDistRef.current = null;
    if (dragModeRef.current && touchesRef.current.size === 0) {
      dragModeRef.current = null;
      if (canvasRef.current) {
        canvasRef.current.style.cursor = spaceDownRef.current ? 'grab' : 'cell';
      }
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { gx, gy } = toGridCoords(e.clientX, e.clientY);
    if (gx < 0 || gy < 0) return;
    const cell = screenToCell(gx, gy, useSheetStore.getState().viewport);
    const { width, height } = viewportSizeRef.current;
    startEditing(cell.row, cell.col, undefined, width, height);
  };

  // Position inline cell editor smoothly over the active cell (even at macro zoom!)
  const editorStyle = editing
    ? (() => {
        const rect = cellToScreenRect(editing.row, editing.col, viewport);
        const lod = getLodTier(viewport.zoom);
        const fontSize =
          lod === 'macro'
            ? Math.min(26, Math.round(13 * Math.min(2.1, viewport.zoom * 0.52)))
            : Math.max(12, Math.round(13 * Math.min(1.2, viewport.zoom)));
        return {
          left: Math.max(ROW_HEADER_WIDTH, ROW_HEADER_WIDTH + rect.x),
          top: Math.max(COL_HEADER_HEIGHT, COL_HEADER_HEIGHT + rect.y),
          width: Math.max(BASE_CELL_WIDTH, rect.width),
          height: Math.max(BASE_CELL_HEIGHT, rect.height),
          fontSize
        };
      })()
    : null;

  return (
    <>
      <canvas
        ref={canvasRef}
        tabIndex={0}
        className="inf-canvas"
        style={{ cursor: 'cell', touchAction: 'none' }}
        onKeyDown={handleCanvasKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        aria-label="Infinite spreadsheet canvas. Use arrow keys to move, F2 or type to edit, Delete to clear."
      />

      {editing && editorStyle && (
        <input
          ref={editorRef}
          className="inf-cell-editor"
          style={editorStyle}
          value={editing.value}
          aria-label={`Edit cell ${editing.row}, ${editing.col}`}
          onChange={e => setEditingValue(e.target.value)}
          onBlur={() => commitEditing(true)}
          onKeyDown={e => {
            const { width, height } = viewportSizeRef.current;
            if (e.key === 'Enter') {
              e.preventDefault();
              commitEditing(true);
              moveActiveCell(e.shiftKey ? -1 : 1, 0, false, width, height);
              canvasRef.current?.focus({ preventScroll: true });
            } else if (e.key === 'Tab') {
              e.preventDefault();
              commitEditing(true);
              moveActiveCell(0, e.shiftKey ? -1 : 1, false, width, height);
              canvasRef.current?.focus({ preventScroll: true });
            } else if (e.key === 'Escape') {
              e.preventDefault();
              commitEditing(false);
              canvasRef.current?.focus({ preventScroll: true });
            }
          }}
        />
      )}
    </>
  );
};
