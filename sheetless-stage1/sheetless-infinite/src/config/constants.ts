export const BASE_CELL_WIDTH = 104;
export const BASE_CELL_HEIGHT = 28;

export const ROW_HEADER_WIDTH = 64;
export const COL_HEADER_HEIGHT = 28;

/** Chunk size for sparse tile storage (64 x 64 = 4,096 cells max per tile). */
export const TILE_ROWS = 64;
export const TILE_COLS = 64;

/**
 * Zoom limits.
 * MIN_ZOOM = 0.03 renders each cell at ~3x1 px (point/heatmap level).
 * MAX_ZOOM = 8.0 renders ~4 cells (about 2x2 to 2x3) across a standard viewport.
 * Change MAX_ZOOM here to tune maximum zoom everywhere.
 */
export const MIN_ZOOM = 0.03;
export const MAX_ZOOM = 8.0;

/**
 * IEEE-754 double precision integers are exact up to 2^53 - 1 (~9e15).
 * Beyond +/- 1e11 world pixels, sub-pixel panning jitter can appear.
 */
export const PRECISION_WARNING_THRESHOLD = 1e11;
