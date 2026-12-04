import { describe, expect, it } from 'vitest';
import {
  BASE_CELL_HEIGHT,
  BASE_CELL_WIDTH,
  MAX_ZOOM,
  MIN_ZOOM
} from '../src/config/constants';
import { colToLabel, formatCellCoord, labelToCol } from '../src/model/coordinates';
import {
  cellToScreenRect,
  getVisibleCellRange,
  screenToCell,
  screenToWorld,
  worldToScreen,
  zoomAtPoint,
  type ViewportTransform
} from '../src/model/viewport';
import { getTileCoords, SparseSheet } from '../src/model/sparseSheet';

describe('Negative & positive column labeling', () => {
  it('maps positive and negative integers bijectively', () => {
    expect(colToLabel(0)).toBe('A');
    expect(colToLabel(25)).toBe('Z');
    expect(colToLabel(26)).toBe('AA');
    expect(colToLabel(-1)).toBe('-A');
    expect(colToLabel(-26)).toBe('-Z');
    expect(colToLabel(-27)).toBe('-AA');
    expect(formatCellCoord(-3, -2)).toBe('-B-3');

    for (let c = -1000; c <= 1000; c++) {
      expect(labelToCol(colToLabel(c))).toBe(c);
    }
  });
});

describe('Viewport coordinate conversion & zoom-around-cursor', () => {
  it('round-trips screen <-> world <-> cell across negative coordinates and zoom', () => {
    const vp: ViewportTransform = { offsetX: 320, offsetY: 180, zoom: 1.75 };
    const world = screenToWorld(120, 45, vp);
    const back = worldToScreen(world.x, world.y, vp);
    expect(back.x).toBeCloseTo(120, 10);
    expect(back.y).toBeCloseTo(45, 10);

    // Screen (0, 0) with positive offset sits in negative cell coordinates
    const negCell = screenToCell(0, 0, vp);
    expect(negCell.col).toBeLessThan(0);
    expect(negCell.row).toBeLessThan(0);

    const rect = cellToScreenRect(-2, -3, vp);
    expect(rect.width).toBeCloseTo(BASE_CELL_WIDTH * 1.75, 10);
    expect(rect.height).toBeCloseTo(BASE_CELL_HEIGHT * 1.75, 10);
    const inside = screenToCell(rect.x + rect.width * 0.5, rect.y + rect.height * 0.5, vp);
    expect(inside).toEqual({ row: -2, col: -3 });
  });

  it('keeps the world point under the anchor pinned during zoomAtPoint', () => {
    const vp: ViewportTransform = { offsetX: -450, offsetY: 220, zoom: 0.85 };
    const anchorX = 640;
    const anchorY = 390;
    const worldBefore = screenToWorld(anchorX, anchorY, vp);

    for (const targetZoom of [0.05, 0.35, 1.0, 2.8, MAX_ZOOM, 999, 0.0001]) {
      const nextVp = zoomAtPoint(vp, targetZoom, anchorX, anchorY);
      expect(nextVp.zoom).toBeGreaterThanOrEqual(MIN_ZOOM);
      expect(nextVp.zoom).toBeLessThanOrEqual(MAX_ZOOM);

      const screenAfter = worldToScreen(worldBefore.x, worldBefore.y, nextVp);
      expect(screenAfter.x).toBeCloseTo(anchorX, 8);
      expect(screenAfter.y).toBeCloseTo(anchorY, 8);
    }
  });

  it('computes visible cell bounds cleanly', () => {
    const vp: ViewportTransform = { offsetX: 0, offsetY: 0, zoom: 1 };
    const range = getVisibleCellRange(vp, BASE_CELL_WIDTH * 5, BASE_CELL_HEIGHT * 4);
    expect(range).toEqual({ startRow: 0, endRow: 3, startCol: 0, endCol: 4 });
  });
});

describe('Sparse 64x64 tiled storage', () => {
  it('stores negative & positive cells sparsely and frees empty tiles on delete', () => {
    const sheet = new SparseSheet();
    expect(sheet.size).toBe(0);
    expect(sheet.tileCount).toBe(0);

    // Tile math for -1,-1 should map to tile (-1,-1) local (63,63)
    expect(getTileCoords(-1, -1)).toEqual({
      tr: -1,
      tc: -1,
      localIndex: 63 * 64 + 63
    });

    sheet.setCell(0, 0, { value: 'Origin' });
    sheet.setCell(-5000, -10000, { value: 42 });
    expect(sheet.size).toBe(2);
    expect(sheet.tileCount).toBe(2);
    expect(sheet.getCell(-5000, -10000)?.value).toBe(42);
    expect(sheet.getCell(-5000, -9999)).toBeUndefined();

    // Clearing removes cell and drops empty tile
    sheet.clearCell(-5000, -10000);
    expect(sheet.size).toBe(1);
    expect(sheet.tileCount).toBe(1);

    sheet.setCell(0, 0, { value: '' });
    expect(sheet.size).toBe(0);
    expect(sheet.tileCount).toBe(0);
  });

  it('handles 1,000,000 sparse filled cells and fast viewport tile queries', () => {
    const sheet = new SparseSheet();
    const tInsert = performance.now();
    // 1000 x 1000 = 1,000,000 cells centered around (-500, -500) to (499, 499)
    for (let r = -500; r < 500; r++) {
      for (let c = -500; c < 500; c++) {
        sheet.setCell(r, c, { value: r * 1000 + c });
      }
    }
    const insertMs = performance.now() - tInsert;
    expect(sheet.size).toBe(1_000_000);

    const tQuery = performance.now();
    let visitedCells = 0;
    sheet.forEachVisibleTile(-10, 30, -10, 20, tile => {
      visitedCells += tile.cells.size;
    });
    const queryMs = performance.now() - tQuery;

    expect(visitedCells).toBeGreaterThan(0);
    expect(queryMs).toBeLessThan(20);
    console.log(
      `[Benchmark] 1,000,000 cells inserted in ${insertMs.toFixed(1)} ms (${sheet.tileCount} tiles); normal viewport tile query in ${queryMs.toFixed(3)} ms`
    );
  });
});
