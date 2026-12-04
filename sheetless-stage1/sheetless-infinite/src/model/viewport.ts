import {
  BASE_CELL_HEIGHT,
  BASE_CELL_WIDTH,
  MAX_ZOOM,
  MIN_ZOOM
} from '../config/constants';

export interface ViewportTransform {
  /** Screen X (relative to grid body left) where world X = 0 sits. */
  offsetX: number;
  /** Screen Y (relative to grid body top) where world Y = 0 sits. */
  offsetY: number;
  /** Scale factor in [MIN_ZOOM, MAX_ZOOM]. 1.0 = 100%. */
  zoom: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface CellCoord {
  row: number;
  col: number;
}

export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VisibleRange {
  startRow: number;
  endRow: number;
  startCol: number;
  endCol: number;
}

export function clampZoom(zoom: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}

/** Converts grid-body screen pixels to world pixels. */
export function screenToWorld(
  screenX: number,
  screenY: number,
  vp: ViewportTransform
): Point2D {
  return {
    x: (screenX - vp.offsetX) / vp.zoom,
    y: (screenY - vp.offsetY) / vp.zoom
  };
}

/** Converts world pixels to grid-body screen pixels. */
export function worldToScreen(
  worldX: number,
  worldY: number,
  vp: ViewportTransform
): Point2D {
  return {
    x: worldX * vp.zoom + vp.offsetX,
    y: worldY * vp.zoom + vp.offsetY
  };
}

/** Converts grid-body screen pixels to integer (row, col), supporting negative coordinates. */
export function screenToCell(
  screenX: number,
  screenY: number,
  vp: ViewportTransform
): CellCoord {
  const world = screenToWorld(screenX, screenY, vp);
  return {
    row: Math.floor(world.y / BASE_CELL_HEIGHT),
    col: Math.floor(world.x / BASE_CELL_WIDTH)
  };
}

/** Converts an integer (row, col) to its screen rectangle relative to the grid body. */
export function cellToScreenRect(
  row: number,
  col: number,
  vp: ViewportTransform
): ScreenRect {
  return {
    x: col * BASE_CELL_WIDTH * vp.zoom + vp.offsetX,
    y: row * BASE_CELL_HEIGHT * vp.zoom + vp.offsetY,
    width: BASE_CELL_WIDTH * vp.zoom,
    height: BASE_CELL_HEIGHT * vp.zoom
  };
}

/**
 * Returns a new viewport zoomed to `nextZoom` while keeping the world point
 * under `(anchorScreenX, anchorScreenY)` pinned to the exact same screen pixel.
 */
export function zoomAtPoint(
  vp: ViewportTransform,
  nextZoom: number,
  anchorScreenX: number,
  anchorScreenY: number
): ViewportTransform {
  const zoom = clampZoom(nextZoom);
  const world = screenToWorld(anchorScreenX, anchorScreenY, vp);
  return {
    zoom,
    offsetX: anchorScreenX - world.x * zoom,
    offsetY: anchorScreenY - world.y * zoom
  };
}

/** Computes the inclusive range of cell indices visible within (width x height) grid pixels. */
export function getVisibleCellRange(
  vp: ViewportTransform,
  viewportWidth: number,
  viewportHeight: number
): VisibleRange {
  const topLeft = screenToCell(0, 0, vp);
  const bottomRight = screenToCell(
    Math.max(0, viewportWidth - 0.001),
    Math.max(0, viewportHeight - 0.001),
    vp
  );
  return {
    startRow: topLeft.row,
    endRow: bottomRight.row,
    startCol: topLeft.col,
    endCol: bottomRight.col
  };
}
