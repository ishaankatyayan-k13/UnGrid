import React, { useMemo, useState } from 'react';
import { formatAddress } from '../model/address';
import type { SearchHit } from '../model/workbookStore';
import type { WorkbookStore } from '../model/workbookStore';

interface FindReplaceModalProps {
  store: WorkbookStore;
  onJumpToHit: (hit: SearchHit) => void;
  onClose: () => void;
}

export const FindReplaceModal: React.FC<FindReplaceModalProps> = ({
  store,
  onJumpToHit,
  onClose
}) => {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [entireCell, setEntireCell] = useState(false);
  const [searchFormulas, setSearchFormulas] = useState(true);
  const [allSheets, setAllSheets] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [status, setStatus] = useState('');

  const options = useMemo(
    () => ({ matchCase, entireCell, searchFormulas, allSheets }),
    [matchCase, entireCell, searchFormulas, allSheets]
  );

  const hits = useMemo(() => store.findMatches(query, options), [store, query, options, status]);
  const activeHit = hits.length ? hits[cursor % hits.length] : null;

  const findNext = () => {
    if (!hits.length) {
      setStatus('No matches found.');
      return;
    }
    const nextIdx = cursor % hits.length;
    onJumpToHit(hits[nextIdx]);
    setCursor((nextIdx + 1) % hits.length);
    setStatus(`Match ${nextIdx + 1} of ${hits.length}`);
  };

  const replaceOne = () => {
    if (!activeHit) {
      setStatus('No match selected.');
      return;
    }
    const count = store.replaceMatches(query, replacement, options, activeHit);
    setStatus(`Replaced ${count} cell.`);
  };

  const replaceAll = () => {
    const count = store.replaceMatches(query, replacement, options);
    setStatus(count ? `Replaced ${count} match${count === 1 ? '' : 'es'}.` : 'No matches found.');
  };

  return (
    <div className="sl-modal-backdrop" role="dialog" aria-modal="true" aria-label="Find and Replace">
      <div className="sl-modal">
        <div className="sl-modal-head">
          <h2>Find &amp; Replace</h2>
          <button type="button" onClick={onClose} aria-label="Close">×</button>
        </div>

        <label className="sl-field">
          <span>Find what</span>
          <input
            autoFocus
            value={query}
            onChange={e => { setQuery(e.target.value); setCursor(0); setStatus(''); }}
            onKeyDown={e => { if (e.key === 'Enter') findNext(); if (e.key === 'Escape') onClose(); }}
            placeholder="Text, number, or formula text"
          />
        </label>

        <label className="sl-field">
          <span>Replace with</span>
          <input
            value={replacement}
            onChange={e => setReplacement(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') onClose(); }}
            placeholder="Replacement text"
          />
        </label>

        <div className="sl-checks">
          <label><input type="checkbox" checked={matchCase} onChange={e => setMatchCase(e.target.checked)} /> Match case</label>
          <label><input type="checkbox" checked={entireCell} onChange={e => setEntireCell(e.target.checked)} /> Entire cell</label>
          <label><input type="checkbox" checked={searchFormulas} onChange={e => setSearchFormulas(e.target.checked)} /> Search formulas</label>
          <label><input type="checkbox" checked={allSheets} onChange={e => setAllSheets(e.target.checked)} /> All sheets</label>
        </div>

        <div className="sl-find-meta">
          {query ? `${hits.length} match${hits.length === 1 ? '' : 'es'}` : 'Enter a search query'}
          {activeHit ? ` · ${activeHit.sheetName}!${formatAddress({ row: activeHit.row, col: activeHit.col })}` : ''}
          {status ? ` · ${status}` : ''}
        </div>

        <div className="sl-modal-actions">
          <button type="button" onClick={findNext}>Find Next</button>
          <button type="button" onClick={replaceOne}>Replace</button>
          <button type="button" className="sl-primary-btn" onClick={replaceAll}>Replace All</button>
        </div>
      </div>
    </div>
  );
};
