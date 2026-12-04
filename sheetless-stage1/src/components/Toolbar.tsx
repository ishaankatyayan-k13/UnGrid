import React, { useRef } from 'react';
import type { CellRange } from '../model/types';
import { formatRange, toggleReferenceAtCursor } from '../model/address';

interface ToolbarProps {
  selection: CellRange;
  formulaDraft: string;
  onFormulaDraftChange: (v: string) => void;
  onCommitFormulaBar: () => void;
  onCancelFormulaBar: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onCopy: () => void;
  onCut: () => void;
  onPaste: (valuesOnly: boolean) => void;
  onInsertRow: () => void;
  onDeleteRow: () => void;
  onInsertCol: () => void;
  onDeleteCol: () => void;
  onHideRow: () => void;
  onHideCol: () => void;
  onUnhideAll: () => void;
  hasHidden: boolean;
  freezeActive: boolean;
  onToggleFreeze: () => void;
  onOpenFind: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  selection,
  formulaDraft,
  onFormulaDraftChange,
  onCommitFormulaBar,
  onCancelFormulaBar,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onCopy,
  onCut,
  onPaste,
  onInsertRow,
  onDeleteRow,
  onInsertCol,
  onDeleteCol,
  onHideRow,
  onHideCol,
  onUnhideAll,
  hasHidden,
  freezeActive,
  onToggleFreeze,
  onOpenFind,
  theme,
  onToggleTheme
}) => {
  const formulaRef = useRef<HTMLInputElement>(null);

  const handleFormulaKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'F4') {
      e.preventDefault();
      const input = formulaRef.current;
      const cursor = input?.selectionStart ?? formulaDraft.length;
      const toggled = toggleReferenceAtCursor(formulaDraft, cursor);
      if (toggled) {
        onFormulaDraftChange(toggled.formula);
        requestAnimationFrame(() => {
          input?.setSelectionRange(toggled.nextStart, toggled.nextEnd);
        });
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      onCommitFormulaBar();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onCancelFormulaBar();
    }
  };

  return (
    <header className="sl-topbar">
      <div className="sl-ribbon-bar">
        <div className="sl-brand">
          <span className="sl-logo" aria-hidden="true">▦</span>
          <div>
            <strong>Sheetless</strong>
            <small>Stage 1 · HyperFormula Engine</small>
          </div>
        </div>

        <div className="sl-tool-groups" role="toolbar" aria-label="Spreadsheet controls">
          <div className="sl-group">
            <button type="button" onClick={onUndo} disabled={!canUndo} title="Undo (Ctrl+Z)">
              ↶ Undo
            </button>
            <button type="button" onClick={onRedo} disabled={!canRedo} title="Redo (Ctrl+Y)">
              ↷ Redo
            </button>
          </div>

          <div className="sl-group">
            <button type="button" onClick={onCopy} title="Copy (Ctrl+C)">Copy</button>
            <button type="button" onClick={onCut} title="Cut (Ctrl+X)">Cut</button>
            <button type="button" onClick={() => onPaste(false)} title="Paste (Ctrl+V)">Paste</button>
            <button type="button" onClick={() => onPaste(true)} title="Paste Values Only (Ctrl+Shift+V)">
              Paste Values
            </button>
          </div>

          <div className="sl-group">
            <button type="button" onClick={onInsertRow} title="Insert row above">+ Row</button>
            <button type="button" onClick={onDeleteRow} title="Delete active row">- Row</button>
            <button type="button" onClick={onInsertCol} title="Insert column left">+ Col</button>
            <button type="button" onClick={onDeleteCol} title="Delete active column">- Col</button>
          </div>

          <div className="sl-group">
            <button type="button" onClick={onHideRow} title="Hide selected rows">Hide Row</button>
            <button type="button" onClick={onHideCol} title="Hide selected columns">Hide Col</button>
            {hasHidden && (
              <button type="button" className="sl-accent-btn" onClick={onUnhideAll} title="Unhide all rows and columns">
                Unhide All
              </button>
            )}
            <button
              type="button"
              className={freezeActive ? 'sl-active-btn' : ''}
              onClick={onToggleFreeze}
              title="Freeze or unfreeze panes at active cell"
            >
              {freezeActive ? '❄ Unfreeze' : '❄ Freeze Panes'}
            </button>
          </div>

          <div className="sl-group">
            <button type="button" onClick={onOpenFind} title="Find and Replace (Ctrl+F)">
              ⌕ Find &amp; Replace
            </button>
            <button type="button" onClick={onToggleTheme} title="Toggle light / dark theme">
              {theme === 'light' ? '◐ Dark' : '☀ Light'}
            </button>
          </div>
        </div>
      </div>

      <div className="sl-formula-bar">
        <output className="sl-name-box" aria-label="Selected range">
          {formatRange(selection)}
        </output>
        <span className="sl-fx" aria-hidden="true">fx</span>
        <input
          ref={formulaRef}
          className="sl-formula-input"
          value={formulaDraft}
          onChange={e => onFormulaDraftChange(e.target.value)}
          onKeyDown={handleFormulaKeyDown}
          placeholder="Type a value or formula (e.g. =SUM(D2:D6)) · Press F4 inside formula to toggle $"
          aria-label="Formula bar"
        />
      </div>
    </header>
  );
};
