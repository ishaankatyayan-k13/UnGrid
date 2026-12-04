import type { CellRecord, SparseSheet } from './sparseSheet';

export interface CellPatch {
  row: number;
  col: number;
  before: CellRecord | undefined;
  after: CellRecord | undefined;
}

export interface HistoryCommand {
  label: string;
  patches: CellPatch[];
}

/**
 * Delta-based unlimited command history.
 * Stores only changed cells (CellPatch[]) rather than full sheet snapshots,
 * keeping memory tiny even with 1,000,000+ cells in the sheet.
 */
export class CommandHistory {
  private undoStack: HistoryCommand[] = [];
  private redoStack: HistoryCommand[] = [];

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get undoCount(): number {
    return this.undoStack.length;
  }

  get redoCount(): number {
    return this.redoStack.length;
  }

  /** Applies patches to `sheet` and records a reversible command. */
  apply(sheet: SparseSheet, label: string, patches: CellPatch[]): boolean {
    const effective = patches.filter(p => !recordsEqual(p.before, p.after));
    if (effective.length === 0) return false;

    for (const patch of effective) {
      sheet.setCell(patch.row, patch.col, patch.after ?? null);
    }
    this.undoStack.push({ label, patches: effective });
    this.redoStack.length = 0;
    return true;
  }

  undo(sheet: SparseSheet): HistoryCommand | null {
    const cmd = this.undoStack.pop();
    if (!cmd) return null;
    for (let i = cmd.patches.length - 1; i >= 0; i--) {
      const patch = cmd.patches[i];
      sheet.setCell(patch.row, patch.col, patch.before ?? null);
    }
    this.redoStack.push(cmd);
    return cmd;
  }

  redo(sheet: SparseSheet): HistoryCommand | null {
    const cmd = this.redoStack.pop();
    if (!cmd) return null;
    for (let i = 0; i < cmd.patches.length; i++) {
      const patch = cmd.patches[i];
      sheet.setCell(patch.row, patch.col, patch.after ?? null);
    }
    this.undoStack.push(cmd);
    return cmd;
  }

  clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }
}

function recordsEqual(a: CellRecord | undefined, b: CellRecord | undefined): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.value === b.value && a.formula === b.formula && a.color === b.color;
}
