import {
  BASE_CELL_HEIGHT,
  BASE_CELL_WIDTH,
  COL_HEADER_HEIGHT,
  ROW_HEADER_WIDTH,
  TILE_COLS,
  TILE_ROWS
} from '../config/constants';
import { colToLabel } from '../model/coordinates';
import {
  isColHeaderHighlighted,
  isRowHeaderHighlighted,
  normalizeCellRange,
  type SelectionArea
} from '../model/selection';
import { SparseSheet } from '../model/sparseSheet';
import {
  type CellCoord,
  getVisibleCellRange,
  type ViewportTransform
} from '../model/viewport';

export type LodTier = 'heatmap' | 'medium' | 'normal' | 'macro';

export function getLodTier(zoom: number): LodTier {
  if (zoom < 0.14) return 'heatmap';
  if (zoom < 0.45) return 'medium';
  if (zoom < 2.2) return 'normal';
  return 'macro';
}

interface ThemePalette {
  bg: string;
  headerBg: string;
  headerText: string;
  headerOriginBg: string;
  headerOriginText: string;
  headerHoverBg: string;
  gridLine: string;
  axisLine: string;
  originFill: string;
  originBorder: string;
  hoverBorder: string;
  selectionFill: string;
  selectionBorder: string;
  activeBorder: string;
  cellText: string;
  numText: string;
  dotColor: string;
  tileHeatColor: string;
}

const LIGHT: ThemePalette = {
  bg: '#ffffff',
  headerBg: '#f2f6f3',
  headerText: '#495f55',
  headerOriginBg: '#d9eee1',
  headerOriginText: '#114b34',
  headerHoverBg: '#e4efe8',
  gridLine: '#e2eae5',
  axisLine: '#8bb89f',
  originFill: 'rgba(22, 91, 65, 0.08)',
  originBorder: '#165b41',
  hoverBorder: '#28885f',
  selectionFill: 'rgba(22, 91, 65, 0.11)',
  selectionBorder: 'rgba(22, 91, 65, 0.55)',
  activeBorder: '#165b41',
  cellText: '#162a23',
  numText: '#0f4c81',
  dotColor: '#19754f',
  tileHeatColor: 'rgba(25, 117, 79, 0.25)'
};

const DARK: ThemePalette = {
  bg: '#162220',
  headerBg: '#1c2b28',
  headerText: '#9bb5a8',
  headerOriginBg: '#234a3c',
  headerOriginText: '#a8f0c6',
  headerHoverBg: '#253935',
  gridLine: '#253733',
  axisLine: '#4a7d66',
  originFill: 'rgba(56, 165, 118, 0.13)',
  originBorder: '#3fb381',
  hoverBorder: '#5fd19f',
  selectionFill: 'rgba(56, 165, 118, 0.18)',
  selectionBorder: 'rgba(95, 209, 159, 0.65)',
  activeBorder: '#4bd497',
  cellText: '#e4f0ea',
  numText: '#7cc4fa',
  dotColor: '#43b884',
  tileHeatColor: 'rgba(67, 184, 132, 0.28)'
};

function clipText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (maxWidth <= 4) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(text.slice(0, mid) + '…').width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? text.slice(0, lo) + '…' : '';
}

export function renderInfiniteGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sheet: SparseSheet,
  vp: ViewportTransform,
  activeCell: CellCoord,
  selectionAreas: SelectionArea[],
  hoveredCell: CellCoord | null,
  theme: 'light' | 'dark'
): void {
  const pal = theme === 'dark' ? DARK : LIGHT;
  const gridW = Math.max(0, width - ROW_HEADER_WIDTH);
  const gridH = Math.max(0, height - COL_HEADER_HEIGHT);
  const cellW = BASE_CELL_WIDTH * vp.zoom;
  const cellH = BASE_CELL_HEIGHT * vp.zoom;
  const lod = getLodTier(vp.zoom);

  // 1. Clear full canvas
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, width, height);

  if (gridW <= 0 || gridH <= 0) return;

  const visible = getVisibleCellRange(vp, gridW, gridH);

  // 2. Clip to grid body area
  ctx.save();
  ctx.beginPath();
  ctx.rect(ROW_HEADER_WIDTH, COL_HEADER_HEIGHT, gridW, gridH);
  ctx.clip();
  ctx.translate(ROW_HEADER_WIDTH, COL_HEADER_HEIGHT);

  // Origin cell background highlight
  if (
    0 >= visible.startRow &&
    0 <= visible.endRow &&
    0 >= visible.startCol &&
    0 <= visible.endCol
  ) {
    const ox = vp.offsetX;
    const oy = vp.offsetY;
    ctx.fillStyle = pal.originFill;
    ctx.fillRect(ox, oy, Math.max(3, cellW), Math.max(3, cellH));
  }

  // 3. Draw grid lines (skip in heatmap LOD for maximum speed & visual clarity)
  if (lod !== 'heatmap') {
    const colStep = cellW < 10 ? Math.ceil(10 / cellW) : 1;
    const rowStep = cellH < 8 ? Math.ceil(8 / cellH) : 1;

    ctx.strokeStyle = pal.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();

    const firstCol = Math.floor(visible.startCol / colStep) * colStep;
    for (let c = firstCol; c <= visible.endCol + 1; c += colStep) {
      const x = Math.floor(c * cellW + vp.offsetX) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, gridH);
    }

    const firstRow = Math.floor(visible.startRow / rowStep) * rowStep;
    for (let r = firstRow; r <= visible.endRow + 1; r += rowStep) {
      const y = Math.floor(r * cellH + vp.offsetY) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(gridW, y);
    }
    ctx.stroke();
  }

  // Draw subtle (0, 0) world axes lines across all LODs so origin never gets lost
  ctx.strokeStyle = pal.axisLine;
  ctx.lineWidth = lod === 'heatmap' ? 1.25 : 1.5;
  ctx.beginPath();
  if (vp.offsetX >= 0 && vp.offsetX <= gridW) {
    const ax = Math.floor(vp.offsetX) + 0.5;
    ctx.moveTo(ax, 0);
    ctx.lineTo(ax, gridH);
  }
  if (vp.offsetY >= 0 && vp.offsetY <= gridH) {
    const ay = Math.floor(vp.offsetY) + 0.5;
    ctx.moveTo(0, ay);
    ctx.lineTo(gridW, ay);
  }
  ctx.stroke();

  // 4. Render only sparse visible tiles
  const fontSize =
    lod === 'macro'
      ? Math.min(26, Math.round(13 * Math.min(2.1, vp.zoom * 0.52)))
      : Math.max(9, Math.round(13 * Math.min(1, vp.zoom)));
  const canDrawText = lod !== 'heatmap' && cellH >= 11 && cellW >= 22;

  if (canDrawText) {
    ctx.font = `500 ${fontSize}px Inter, "Segoe UI", sans-serif`;
    ctx.textBaseline = 'middle';
  }

  sheet.forEachVisibleTile(
    visible.startRow,
    visible.endRow,
    visible.startCol,
    visible.endCol,
    (tile) => {
      const baseR = tile.tr * TILE_ROWS;
      const baseC = tile.tc * TILE_COLS;

      // In extreme zoom-out where each cell < 1.5px wide, draw fast chunk density blocks
      if (lod === 'heatmap' && cellW < 3.5) {
        const tx = baseC * cellW + vp.offsetX;
        const ty = baseR * cellH + vp.offsetY;
        const tw = Math.max(2, TILE_COLS * cellW);
        const th = Math.max(2, TILE_ROWS * cellH);
        const density = Math.min(1, tile.cells.size / 120);
        ctx.fillStyle = `rgba(25, 135, 84, ${0.22 + density * 0.68})`;
        ctx.fillRect(tx, ty, tw, th);
        return;
      }

      for (const [localIndex, record] of tile.cells.entries()) {
        const r = baseR + Math.floor(localIndex / TILE_COLS);
        const c = baseC + (localIndex % TILE_COLS);
        if (
          r < visible.startRow ||
          r > visible.endRow ||
          c < visible.startCol ||
          c > visible.endCol
        ) {
          continue;
        }

        const x = c * cellW + vp.offsetX;
        const y = r * cellH + vp.offsetY;

        if (lod === 'heatmap') {
          ctx.fillStyle = record.color ?? pal.dotColor;
          ctx.fillRect(x, y, Math.max(2, cellW), Math.max(2, cellH));
          continue;
        }

        if (record.color) {
          ctx.fillStyle = record.color + '22';
          ctx.fillRect(x + 1, y + 1, Math.max(0, cellW - 2), Math.max(0, cellH - 2));
        }

        if (canDrawText) {
          const pad = Math.max(3, Math.min(12, 6 * vp.zoom));
          const isNum = typeof record.value === 'number';
          const text = String(record.value);
          const clipped = clipText(ctx, text, cellW - pad * 2);
          if (clipped) {
            ctx.fillStyle = isNum ? pal.numText : pal.cellText;
            ctx.textAlign = isNum ? 'right' : 'left';
            const tx = isNum ? x + cellW - pad : x + pad;
            ctx.fillText(clipped, tx, y + cellH / 2);
          }
        }
      }
    }
  );

  // Origin cell border, selection areas, & active cell outline
  if (lod !== 'heatmap') {
    if (
      0 >= visible.startRow &&
      0 <= visible.endRow &&
      0 >= visible.startCol &&
      0 <= visible.endCol
    ) {
      ctx.strokeStyle = pal.originBorder;
      ctx.lineWidth = 1;
      ctx.strokeRect(
        Math.floor(vp.offsetX) + 0.5,
        Math.floor(vp.offsetY) + 0.5,
        Math.max(1, cellW - 1),
        Math.max(1, cellH - 1)
      );
    }

    // Draw all selection areas (supports single, range, whole row/col, multi-area Ctrl+Click)
    for (const area of selectionAreas) {
      let rx = 0, ry = 0, rw = 0, rh = 0;
      if (area.kind === 'rows') {
        const lo = Math.min(area.startRow, area.endRow);
        const hi = Math.max(area.startRow, area.endRow);
        rx = 0;
        rw = gridW;
        ry = lo * cellH + vp.offsetY;
        rh = (hi - lo + 1) * cellH;
      } else if (area.kind === 'cols') {
        const lo = Math.min(area.startCol, area.endCol);
        const hi = Math.max(area.startCol, area.endCol);
        rx = lo * cellW + vp.offsetX;
        rw = (hi - lo + 1) * cellW;
        ry = 0;
        rh = gridH;
      } else {
        const n = normalizeCellRange(area.start, area.end);
        rx = n.startCol * cellW + vp.offsetX;
        ry = n.startRow * cellH + vp.offsetY;
        rw = (n.endCol - n.startCol + 1) * cellW;
        rh = (n.endRow - n.startRow + 1) * cellH;
      }
      ctx.fillStyle = pal.selectionFill;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = pal.selectionBorder;
      ctx.lineWidth = 1.25;
      ctx.strokeRect(rx + 0.5, ry + 0.5, Math.max(1, rw - 1), Math.max(1, rh - 1));
    }

    if (hoveredCell) {
      const hx = hoveredCell.col * cellW + vp.offsetX;
      const hy = hoveredCell.row * cellH + vp.offsetY;
      ctx.strokeStyle = pal.hoverBorder;
      ctx.lineWidth = 1;
      ctx.strokeRect(hx + 0.5, hy + 0.5, Math.max(1, cellW - 1), Math.max(1, cellH - 1));
    }

    // Active cell crisp focus border + corner handle
    const ax = activeCell.col * cellW + vp.offsetX;
    const ay = activeCell.row * cellH + vp.offsetY;
    ctx.strokeStyle = pal.activeBorder;
    ctx.lineWidth = 2;
    ctx.strokeRect(ax + 1, ay + 1, Math.max(1, cellW - 2), Math.max(1, cellH - 2));
    if (cellW >= 16 && cellH >= 10) {
      ctx.fillStyle = pal.activeBorder;
      ctx.fillRect(ax + cellW - 5, ay + cellH - 5, 6, 6);
    }
  }

  ctx.restore();

  // 5. Pinned Column Headers
  ctx.save();
  ctx.beginPath();
  ctx.rect(ROW_HEADER_WIDTH, 0, gridW, COL_HEADER_HEIGHT);
  ctx.clip();
  ctx.fillStyle = pal.headerBg;
  ctx.fillRect(ROW_HEADER_WIDTH, 0, gridW, COL_HEADER_HEIGHT);

  const labelStepX = cellW < 34 ? Math.ceil(38 / cellW) : 1;
  const startColAligned = Math.floor(visible.startCol / labelStepX) * labelStepX;
  ctx.font = '600 11.5px Inter, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let c = startColAligned; c <= visible.endCol; c += labelStepX) {
    const x = ROW_HEADER_WIDTH + c * cellW + vp.offsetX;
    const spanW = cellW * labelStepX;
    if (isColHeaderHighlighted(c, selectionAreas) && labelStepX === 1) {
      ctx.fillStyle = pal.headerHoverBg;
      ctx.fillRect(x, 0, cellW, COL_HEADER_HEIGHT);
    } else if (c === 0 && labelStepX === 1) {
      ctx.fillStyle = pal.headerOriginBg;
      ctx.fillRect(x, 0, cellW, COL_HEADER_HEIGHT);
    }
    ctx.strokeStyle = pal.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.floor(x) + 0.5, 0);
    ctx.lineTo(Math.floor(x) + 0.5, COL_HEADER_HEIGHT);
    ctx.stroke();

    ctx.fillStyle = c === 0 ? pal.headerOriginText : pal.headerText;
    ctx.fillText(colToLabel(c), x + spanW / 2, COL_HEADER_HEIGHT / 2);
  }
  ctx.strokeStyle = pal.axisLine;
  ctx.beginPath();
  ctx.moveTo(ROW_HEADER_WIDTH, COL_HEADER_HEIGHT - 0.5);
  ctx.lineTo(width, COL_HEADER_HEIGHT - 0.5);
  ctx.stroke();
  ctx.restore();

  // 6. Pinned Row Headers
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, COL_HEADER_HEIGHT, ROW_HEADER_WIDTH, gridH);
  ctx.clip();
  ctx.fillStyle = pal.headerBg;
  ctx.fillRect(0, COL_HEADER_HEIGHT, ROW_HEADER_WIDTH, gridH);

  const labelStepY = cellH < 18 ? Math.ceil(20 / cellH) : 1;
  const startRowAligned = Math.floor(visible.startRow / labelStepY) * labelStepY;
  ctx.font = '600 11px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let r = startRowAligned; r <= visible.endRow; r += labelStepY) {
    const y = COL_HEADER_HEIGHT + r * cellH + vp.offsetY;
    const spanH = cellH * labelStepY;
    if (isRowHeaderHighlighted(r, selectionAreas) && labelStepY === 1) {
      ctx.fillStyle = pal.headerHoverBg;
      ctx.fillRect(0, y, ROW_HEADER_WIDTH, cellH);
    } else if (r === 0 && labelStepY === 1) {
      ctx.fillStyle = pal.headerOriginBg;
      ctx.fillRect(0, y, ROW_HEADER_WIDTH, cellH);
    }
    ctx.strokeStyle = pal.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, Math.floor(y) + 0.5);
    ctx.lineTo(ROW_HEADER_WIDTH, Math.floor(y) + 0.5);
    ctx.stroke();

    ctx.fillStyle = r === 0 ? pal.headerOriginText : pal.headerText;
    ctx.fillText(String(r), ROW_HEADER_WIDTH / 2, y + spanH / 2);
  }
  ctx.strokeStyle = pal.axisLine;
  ctx.beginPath();
  ctx.moveTo(ROW_HEADER_WIDTH - 0.5, COL_HEADER_HEIGHT);
  ctx.lineTo(ROW_HEADER_WIDTH - 0.5, height);
  ctx.stroke();
  ctx.restore();

  // 7. Top-left origin corner badge
  ctx.fillStyle = pal.headerBg;
  ctx.fillRect(0, 0, ROW_HEADER_WIDTH, COL_HEADER_HEIGHT);
  ctx.strokeStyle = pal.axisLine;
  ctx.strokeRect(0.5, 0.5, ROW_HEADER_WIDTH - 1, COL_HEADER_HEIGHT - 1);
  ctx.fillStyle = pal.headerOriginText;
  ctx.font = '700 10.5px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('0,0', ROW_HEADER_WIDTH / 2, COL_HEADER_HEIGHT / 2);
}
