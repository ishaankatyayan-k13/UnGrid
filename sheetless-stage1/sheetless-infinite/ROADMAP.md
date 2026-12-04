# Sheetless — Infinite Canvas Spreadsheet (Downloadable & Runnable)

## Quick Start (Zero Install)
1. Double-click **`Sheetless-Infinite.html`** in any modern browser (Chrome, Edge, Firefox, Safari) — works completely offline over `file://` with local autosave, JSON save/open, and sanitized CSV export.

## Run From Source (Developers)
```bash
npm install
npm run dev     # Starts local dev server
npm test        # Runs Vitest unit tests + 1M-cell sparse benchmark
npm run build   # Builds dist bundle
```

## Implemented (Stages 1 & 2)
- **Sparse 64×64 tiled storage** (`src/model/sparseSheet.ts`): stores only non-empty cells; clearing cells frees empty tiles back to 0 memory.
- **Infinite negative & positive coordinates** (`src/model/coordinates.ts`): rows `... -2, -1, 0, 1, 2 ...`, columns `... -B, -A, A, B ...`, with origin `A0 (0, 0)` highlighted.
- **HiDPI Canvas Renderer with 4-tier LOD** (`src/canvas/renderer.ts`):
  - `heatmap` (`< 14%`): chunk density blocks / colored points (no grid lines or text)
  - `medium` (`14%–45%`): grid lines + clipped text when legible
  - `normal` (`45%–220%`): full crisp borders, text, selection, and pinned headers
  - `macro` (`220%–800%`): large typography up to `MAX_ZOOM = 8.0` (~4 cells fill viewport)
- **Pan & Zoom** (`src/canvas/GridCanvas.tsx`, `src/model/viewport.ts`):
  - Pan: `Space + Drag`, Middle-click drag, Trackpad two-finger scroll, 1-finger touch drag, Arrow keys.
  - Zoom: `Ctrl/Cmd + Wheel`, Trackpad pinch, 2-finger touch pinch, `Ctrl+=` / `Ctrl+-` / `Ctrl+0`, logarithmic slider, `100%` reset. Respects `prefers-reduced-motion`.
- **Selection, Editing & Delta Undo/Redo** (`src/model/selection.ts`, `src/model/history.ts`, `src/store/useSheetStore.ts`):
  - Single cells, ranges, whole infinite rows/columns, and multi-area `Ctrl/Cmd + Click` selections.
  - Click & type, `F2` or double-click inline editor, `Enter`/`Tab`/`Esc`, and Value Bar.
  - Large-delete confirmation guard showing exact affected cell count.
  - Delta-only `CommandHistory` (stores only `CellPatch` changes, not full snapshots).
  - Compact JSON save/open, sanitized CSV export (`=`, `+`, `-`, `@` escaped), and `localStorage` autosave.

## Remaining Roadmap (Stages 3–5)
- **Stage 3**: Insert/delete rows & columns with shifting, drag-fill handle (pattern & formula extension), paste extending into empty space, drag-to-move, cut/copy/paste.
- **Stage 4**: Corner minimap, Jump to data, Go to cell (`B12` or `-3, 40`), cell formatting (currency/percent/date/bold/colors/wrap), `.xlsx` & PNG export.
- **Stage 5**: Formulas via HyperFormula (recommended approach: map an active positive-offset working window or shift coordinates on demand so negative grid coords map cleanly to HyperFormula's `>= 0, >= 0` index space), touch long-press menu, and live 1M-cell browser frame-time benchmark page.

## Precision & Scale Notes
- JavaScript `number` integers are exact up to `2^53 - 1`. Beyond `±10^11` world pixels, the status bar displays a floating-point precision warning. For multi-trillion-cell pans, rebase coordinates relative to the nearest `64×64` tile.
