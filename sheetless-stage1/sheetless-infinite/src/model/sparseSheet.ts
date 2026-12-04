import { TILE_COLS, TILE_ROWS } from '../config/constants';

export type CellScalar = string | number | boolean;

export interface CellRecord {
  value: CellScalar;
  /** Optional formula or display color hook for future stages. */
  formula?: string;
  color?: string;
}

export interface SparseTile {
  tr: number;
  tc: number;
  /** Keyed by localRow * TILE_COLS + localCol (0..4095). */
  cells: Map<number, CellRecord>;
}

export interface DataBounds {
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
}

const posMod = (n: number, m: number): number => ((n % m) + m) % m;

export function getTileCoords(row: number, col: number): {
  tr: number;
  tc: number;
  localIndex: number;
} {
  const tr = Math.floor(row / TILE_ROWS);
  const tc = Math.floor(col / TILE_COLS);
  const lr = posMod(row, TILE_ROWS);
  const lc = posMod(col, TILE_COLS);
  return { tr, tc, localIndex: lr * TILE_COLS + lc };
}

export function tileKey(tr: number, tc: number): string {
  return `${tr},${tc}`;
}

/**
 * Pure sparse storage backed by 64x64 chunked tiles.
 * Empty cells and empty tiles occupy zero memory.
 * Works identically across negative and positive coordinates.
 */
export class SparseSheet {
  private tiles = new Map<string, SparseTile>();
  private totalCells = 0;

  get size(): number {
    return this.totalCells;
  }

  get tileCount(): number {
    return this.tiles.size;
  }

  getCell(row: number, col: number): CellRecord | undefined {
    const { tr, tc, localIndex } = getTileCoords(row, col);
    return this.tiles.get(tileKey(tr, tc))?.cells.get(localIndex);
  }

  setCell(row: number, col: number, record: CellRecord | null | undefined): void {
    if (!Number.isInteger(row) || !Number.isInteger(col)) {
      throw new Error(`Cell coordinates must be integers: (${row}, ${col})`);
    }
    const { tr, tc, localIndex } = getTileCoords(row, col);
    const key = tileKey(tr, tc);

    if (
      record === null ||
      record === undefined ||
      record.value === ''
    ) {
      const existingTile = this.tiles.get(key);
      if (!existingTile) return;
      if (existingTile.cells.delete(localIndex)) {
        this.totalCells--;
        if (existingTile.cells.size === 0) {
          this.tiles.delete(key);
        }
      }
      return;
    }

    let tile = this.tiles.get(key);
    if (!tile) {
      tile = { tr, tc, cells: new Map() };
      this.tiles.set(key, tile);
    }
    if (!tile.cells.has(localIndex)) {
      this.totalCells++;
    }
    tile.cells.set(localIndex, record);
  }

  clearCell(row: number, col: number): void {
    this.setCell(row, col, null);
  }

  getTile(tr: number, tc: number): SparseTile | undefined {
    return this.tiles.get(tileKey(tr, tc));
  }

  getAllTiles(): IterableIterator<SparseTile> {
    return this.tiles.values();
  }

  /** Iterates only tiles intersecting [startRow..endRow] x [startCol..endCol]. */
  forEachVisibleTile(
    startRow: number,
    endRow: number,
    startCol: number,
    endCol: number,
    visitor: (tile: SparseTile) => void
  ): void {
    const minTr = Math.floor(startRow / TILE_ROWS);
    const maxTr = Math.floor(endRow / TILE_ROWS);
    const minTc = Math.floor(startCol / TILE_COLS);
    const maxTc = Math.floor(endCol / TILE_COLS);

    // When zoomed out over vast regions, iterating tiles Map directly can be faster
    // than looping over millions of empty tile coordinates.
    const spanCount = (maxTr - minTr + 1) * (maxTc - minTc + 1);
    if (spanCount > this.tiles.size * 2) {
      for (const tile of this.tiles.values()) {
        if (
          tile.tr >= minTr &&
          tile.tr <= maxTr &&
          tile.tc >= minTc &&
          tile.tc <= maxTc
        ) {
          visitor(tile);
        }
      }
      return;
    }

    for (let tr = minTr; tr <= maxTr; tr++) {
      for (let tc = minTc; tc <= maxTc; tc++) {
        const tile = this.tiles.get(tileKey(tr, tc));
        if (tile) visitor(tile);
      }
    }
  }

  getDataBounds(): DataBounds | null {
    if (this.totalCells === 0) return null;
    let minRow = Infinity;
    let maxRow = -Infinity;
    let minCol = Infinity;
    let maxCol = -Infinity;

    for (const tile of this.tiles.values()) {
      const baseR = tile.tr * TILE_ROWS;
      const baseC = tile.tc * TILE_COLS;
      for (const localIndex of tile.cells.keys()) {
        const r = baseR + Math.floor(localIndex / TILE_COLS);
        const c = baseC + (localIndex % TILE_COLS);
        if (r < minRow) minRow = r;
        if (r > maxRow) maxRow = r;
        if (c < minCol) minCol = c;
        if (c > maxCol) maxCol = c;
      }
    }
    return { minRow, maxRow, minCol, maxCol };
  }
}

export function createStarterSparseSheet(): SparseSheet {
  const sheet = new SparseSheet();
  const headers = ['Order ID', 'Customer', 'Region', 'Amount', 'Status'];
  headers.forEach((h, c) => sheet.setCell(0, c, { value: h }));

  const rows: [string, string, string, number, string][] = [
    ['SO-1048', 'Olive Market', 'North', 48.0, 'Paid'],
    ['SO-1047', 'Cedar Goods', 'West', 72.5, 'Paid'],
    ['SO-1046', 'Juniper Shop', 'East', 36.0, 'Pending'],
    ['SO-1045', 'Willow & Co.', 'South', 54.0, 'Paid'],
    ['SO-1044', 'Olive Market', 'North', 96.0, 'Paid'],
    ['SO-1043', 'Maple Trading', 'West', 64.0, 'Refunded'],
    ['SO-1042', 'Alder Supply', 'North', 128.0, 'Paid']
  ];
  rows.forEach((r, idx) => {
    r.forEach((v, c) => sheet.setCell(idx + 1, c, { value: v }));
  });

  // Demonstrate negative coordinates working seamlessly
  sheet.setCell(-2, -2, { value: 'Negative quadrant (-2, -B)', color: '#d97706' });
  sheet.setCell(-1, -1, { value: 'Origin neighbor (-1, -A)', color: '#2563eb' });
  sheet.setCell(-3, 2, { value: 'Above header (-3, C)', color: '#059669' });
  sheet.setCell(4, -2, { value: 'Left of A (4, -B)', color: '#7c3aed' });

  return sheet;
}
