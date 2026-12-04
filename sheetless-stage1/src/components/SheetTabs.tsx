import React, { useState } from 'react';
import type { SheetData } from '../model/types';

interface SheetTabsProps {
  sheets: SheetData[];
  activeSheetId: string;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onReorder: (id: string, newIndex: number) => void;
}

export const SheetTabs: React.FC<SheetTabsProps> = ({
  sheets,
  activeSheetId,
  onSelect,
  onAdd,
  onRename,
  onDelete,
  onReorder
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const startRename = (sheet: SheetData) => {
    setEditingId(sheet.id);
    setDraftName(sheet.name);
  };

  const commitRename = (id: string) => {
    if (draftName.trim()) onRename(id, draftName.trim());
    setEditingId(null);
  };

  return (
    <div className="sl-sheet-bar" role="tablist" aria-label="Workbook sheets">
      <button
        type="button"
        className="sl-add-sheet"
        onClick={onAdd}
        title="Add sheet"
        aria-label="Add new sheet"
      >
        +
      </button>

      <div className="sl-tabs-scroll">
        {sheets.map((sheet, index) => {
          const isActive = sheet.id === activeSheetId;
          return (
            <div
              key={sheet.id}
              className={`sl-sheet-tab ${isActive ? 'active' : ''}`}
              draggable={editingId !== sheet.id}
              onDragStart={() => setDraggedId(sheet.id)}
              onDragOver={e => e.preventDefault()}
              onDrop={() => {
                if (draggedId && draggedId !== sheet.id) {
                  onReorder(draggedId, index);
                }
                setDraggedId(null);
              }}
            >
              {editingId === sheet.id ? (
                <input
                  className="sl-tab-rename"
                  value={draftName}
                  autoFocus
                  onChange={e => setDraftName(e.target.value)}
                  onBlur={() => commitRename(sheet.id)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') commitRename(sheet.id);
                    else if (e.key === 'Escape') setEditingId(null);
                  }}
                />
              ) : (
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className="sl-tab-btn"
                  onClick={() => onSelect(sheet.id)}
                  onDoubleClick={() => startRename(sheet)}
                  title="Click to switch · Double-click to rename · Drag to reorder"
                >
                  {sheet.name}
                </button>
              )}

              {sheets.length > 1 && (
                <button
                  type="button"
                  className="sl-tab-del"
                  aria-label={`Delete ${sheet.name}`}
                  title={`Delete ${sheet.name}`}
                  onClick={e => {
                    e.stopPropagation();
                    onDelete(sheet.id);
                  }}
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
