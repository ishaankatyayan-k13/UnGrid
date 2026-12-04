'use strict';
/* Interactive workbook layer for the Sheetless shell. */
(() => {
  const byId = id => document.getElementById(id);
  const mainTable = () => byId('table');
  const grid = () => document.querySelector('main.book .grid');
  const studio = () => document.querySelector('.studio');
  const numeric = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

  const clone = value => typeof structuredClone === 'function'
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));

  const readSetting = (key, fallback) => {
    try { return localStorage.getItem(key) ?? fallback; }
    catch { return fallback; }
  };
  const writeSetting = (key, value) => {
    try { localStorage.setItem(key, value); }
    catch { /* private browsing */ }
  };

  let active = { r: 0, c: 0 };
  let anchor = { r: 0, c: 0 };
  let kind = 'cell';
  let dragging = false;
  let editing = null;
  let sortState = null;
  let valueBarDirty = false;
  let gridlinesOn = readSetting('sheetless-gridlines', 'on') !== 'off';

  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  const rowCount = () => state.sheet.rows.length;
  const columnCount = () => state.sheet.headers.length;

  function columnName(index) {
    let name = '';
    let n = index + 1;
    while (n > 0) {
      const part = (n - 1) % 26;
      name = String.fromCharCode(65 + part) + name;
      n = Math.floor((n - 1) / 26);
    }
    return name;
  }
  const cellRef = (r, c) => columnName(c) + (r + 1);

  function bounds() {
    if (kind === 'col') {
      return { r1: 0, r2: Math.max(0, rowCount() - 1), c1: active.c, c2: active.c };
    }
    if (kind === 'row') {
      return { r1: active.r, r2: active.r, c1: 0, c2: Math.max(0, columnCount() - 1) };
    }
    return {
      r1: Math.min(anchor.r, active.r),
      r2: Math.max(anchor.r, active.r),
      c1: Math.min(anchor.c, active.c),
      c2: Math.max(anchor.c, active.c)
    };
  }

  function isTyping(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  function updateValueBar() {
    const input = byId('cellValue');
    const address = byId('address');
    if (!input || !address) return;
    const b = bounds();
    if (kind === 'col') address.textContent = columnName(active.c) + ':' + columnName(active.c);
    else if (kind === 'row') address.textContent = (active.r + 1) + ':' + (active.r + 1);
    else address.textContent = b.r1 === b.r2 && b.c1 === b.c2
      ? cellRef(active.r, active.c)
      : cellRef(b.r1, b.c1) + ':' + cellRef(b.r2, b.c2);
    const value = state.sheet.rows[active.r]?.[active.c] ?? '';
    if (document.activeElement !== input || !valueBarDirty) {
      input.value = value;
      valueBarDirty = false;
    }
  }

  function updateFooter() {
    const s = state.sheet;
    const start = page * size;
    const base = s.rows.length
      ? 'Showing ' + (start + 1) + '–' + Math.min(start + size, s.rows.length) + ' of ' + s.rows.length + ' rows'
      : '0 rows';
    const b = bounds();
    const numbers = [];
    for (let r = b.r1; r <= b.r2; r++) {
      for (let c = b.c1; c <= b.c2; c++) {
        const value = s.rows[r]?.[c];
        if (value !== undefined && value !== '' && s.types[c] === 'number' && numeric.test(value)) {
          numbers.push(Number(value));
        }
      }
    }
    let stats = '';
    if (!s.rows.length) stats = 'No rows';
    else if (kind === 'col') {
      const count = rowCount();
      stats = columnName(active.c) + ' column · ' + count + ' cell' + (count === 1 ? '' : 's');
    } else if (kind === 'row') {
      stats = 'Row ' + (active.r + 1) + ' · ' + columnCount() + ' cells';
    } else if (b.r1 === b.r2 && b.c1 === b.c2) {
      const value = String(s.rows[active.r]?.[active.c] ?? '').replace(/\s+/g, ' ').trim();
      stats = cellRef(active.r, active.c) + (value ? ' · ' + (value.length > 30 ? value.slice(0, 29) + '…' : value) : '');
    } else {
      const count = (b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1);
      stats = count + ' cell' + (count === 1 ? '' : 's') + ' selected';
    }
    if (numbers.length > 1) {
      const total = numbers.reduce((a, b) => a + b, 0);
      const sum = 'Sum ' + (Number.isInteger(total) ? String(total) : total.toFixed(2));
      stats += stats ? ' · ' + sum : sum;
    }
    byId('range').textContent = base;
    const selection = byId('selectionStats');
    if (selection) selection.textContent = stats;
  }

  function enhanceTable() {
    const table = mainTable();
    if (!table) return;
    const start = page * size;
    const head = table.tHead?.rows[0];
    if (head) {
      Array.from(head.cells).forEach((cell, index) => {
        if (index === 0) {
          cell.setAttribute('scope', 'col');
          return;
        }
        const c = index - 1;
        cell.dataset.col = String(c);
        cell.classList.add('colhead');
        cell.setAttribute('scope', 'col');
        cell.title = 'Click to select this column. Double-click to sort.';
        if (sortState && sortState.c === c) {
          const mark = document.createElement('span');
          mark.className = 'sortMark';
          mark.textContent = sortState.dir === 'asc' ? '▲' : '▼';
          cell.append(mark);
        }
      });
    }
    const body = table.tBodies[0];
    if (body) {
      Array.from(body.rows).forEach((row, offset) => {
        const r = start + offset;
        if (row.cells.length === 1 && row.cells[0].colSpan > 1) {
          row.cells[0].classList.add('emptyCell');
          return;
        }
        Array.from(row.cells).forEach((cell, index) => {
          if (index === 0) {
            cell.dataset.row = String(r);
            cell.dataset.col = '-1';
            cell.classList.add('rowhead');
            cell.title = 'Select this row.';
            cell.setAttribute('scope', 'row');
          } else {
            cell.dataset.row = String(r);
            cell.dataset.col = String(index - 1);
            cell.classList.add('cell');
          }
        });
      });
    }
    table.setAttribute('role', 'grid');
    table.querySelectorAll('tr').forEach(row => row.setAttribute('role', 'row'));
    table.querySelectorAll('th').forEach(cell => cell.setAttribute('role', 'columnheader'));
    table.querySelectorAll('td.cell').forEach(cell => cell.setAttribute('role', 'gridcell'));
  }

  function applySelection() {
    const table = mainTable();
    if (!table) return;
    const b = bounds();
    table.querySelectorAll('.range,.active,.sel').forEach(cell => cell.classList.remove('range', 'active', 'sel'));

    table.querySelectorAll('th.colhead').forEach(cell => {
      const c = Number(cell.dataset.col);
      if (kind === 'col' && c === active.c) {
        cell.classList.add('sel');
        cell.setAttribute('aria-sort', sortState && sortState.c === c
          ? (sortState.dir === 'asc' ? 'ascending' : 'descending')
          : 'none');
      } else {
        cell.removeAttribute('aria-sort');
      }
    });

    table.querySelectorAll('td.cell').forEach(cell => {
      const r = Number(cell.dataset.row);
      const c = Number(cell.dataset.col);
      let selected = false;
      let focused = false;
      if (kind === 'col' && c === active.c) selected = true;
      else if (kind === 'row' && r === active.r) selected = true;
      else if (kind === 'cell' && r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2) {
        selected = true;
        focused = r === active.r && c === active.c;
      }
      if (focused) cell.classList.add('active');
      else if (selected) cell.classList.add('range');
      cell.setAttribute('aria-selected', selected ? 'true' : 'false');
    });

    table.querySelectorAll('td.rowhead').forEach(cell => {
      const selected = kind === 'row' && Number(cell.dataset.row) === active.r;
      if (selected) cell.classList.add('sel');
      cell.setAttribute('aria-selected', selected ? 'true' : 'false');
    });

    updateValueBar();
    updateFooter();
  }

  function syncAfterRender() {
    const s = state.sheet;
    if (!s.rows.length || !s.headers.length) {
      active = { r: 0, c: 0 };
      anchor = { ...active };
      kind = 'cell';
    } else {
      active.r = clamp(active.r, 0, s.rows.length - 1);
      active.c = clamp(active.c, 0, s.headers.length - 1);
      anchor.r = clamp(anchor.r, 0, s.rows.length - 1);
      anchor.c = clamp(anchor.c, 0, s.headers.length - 1);
      const start = page * size;
      if (active.r < start || active.r >= start + size) {
        active.r = clamp(start, 0, s.rows.length - 1);
      }
    }
    enhanceTable();
    applySelection();
    const redo = byId('redo');
    if (redo) redo.disabled = !redoStack.length;
    const toggle = byId('gridlines');
    if (toggle) toggle.setAttribute('aria-pressed', String(gridlinesOn));
    mainTable()?.classList.toggle('no-gridlines', !gridlinesOn);
    window.SheetlessDeck?.sync();
  }

  /* Keep app.js's rendering, then add the interaction layer. */
  const baseRender = render;
  render = function () {
    baseRender();
    syncAfterRender();
  };

  /* Replace the preview dialog so applying a change also resets redo and selection. */
  preview = function (next, label, detail) {
    openDialog('Preview change');
    body.append(
      el('h3', label),
      el('p', detail),
      el('p', state.sheet.rows.length + ' rows before · ' + next.sheet.rows.length +
        ' rows after · ' + next.sheet.headers.length + ' resulting columns')
    );
    const wrap = el('div', undefined, 'dialogGrid');
    const table = el('table');
    fillGrid(table, next.sheet, 0, 25);
    wrap.append(table);
    body.append(wrap);
    if (next.sheet.rows.length > 25) body.append(el('small', 'Preview shows the first 25 resulting rows.'));
    actions.append(button('Cancel', close), button('Apply', () => {
      stack.push(clone(state));
      redoStack.length = 0;
      state = next;
      page = 0;
      version++;
      sortState = null;
      active = { r: 0, c: 0 };
      anchor = { ...active };
      kind = 'cell';
      record(label);
      close();
      render();
      notice('Applied. Use Undo to restore the previous view.');
    }, 'primary'));
  };

  function commitSheet(sheet, label, step, options = {}) {
    stack.push(clone(state));
    redoStack.length = 0;
    if (step) {
      state = {
        ...state,
        original: state.original || state.sheet,
        steps: [...(state.steps || []), step],
        sheet
      };
    } else {
      /* Direct edits cannot be replayed, so bake them into a fresh original. */
      state = { ...state, original: sheet, steps: [], sheet };
    }
    version++;
    if (options.range) {
      anchor = { ...options.range.start };
      active = { ...options.range.end };
      kind = 'cell';
    } else if (options.active) {
      active = { ...options.active };
      anchor = { ...options.active };
      kind = 'cell';
    }
    if (rowCount()) {
      active.r = clamp(active.r, 0, rowCount() - 1);
      active.c = clamp(active.c, 0, columnCount() - 1);
      anchor.r = clamp(anchor.r, 0, rowCount() - 1);
      anchor.c = clamp(anchor.c, 0, columnCount() - 1);
      page = Math.floor(active.r / size);
    }
    record(label);
    render();
    notice(label + '. Use Undo to restore.');
  }

  function bookUndo() {
    if (editing) {
      finishEdit(false);
      return;
    }
    if (!stack.length) {
      notice('Nothing to undo.');
      return;
    }
    redoStack.push(clone(state));
    state = stack.pop();
    version++;
    page = 0;
    sortState = null;
    active = { r: 0, c: 0 };
    anchor = { ...active };
    kind = 'cell';
    record('Undo');
    render();
    notice('Previous view restored.');
  }

  function bookRedo() {
    if (editing && !finishEdit(true)) return;
    if (!redoStack.length) {
      notice('Nothing to redo.');
      return;
    }
    stack.push(clone(state));
    state = redoStack.pop();
    version++;
    page = 0;
    sortState = null;
    active = { r: 0, c: 0 };
    anchor = { ...active };
    kind = 'cell';
    record('Redo');
    render();
    notice('Change restored.');
  }

  function ensureVisible(r, c) {
    const table = mainTable();
    if (!table) return;
    const cell = table.querySelector('td.cell[data-row="' + r + '"][data-col="' + c + '"]');
    if (cell) cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function goTo(r, c, options = {}) {
    const s = state.sheet;
    if (!s.rows.length) {
      notice('There are no rows to move through.');
      return;
    }
    r = clamp(r, 0, s.rows.length - 1);
    c = clamp(c, 0, s.headers.length - 1);
    if (options.extend) {
      if (!anchor) anchor = { ...active };
    } else {
      anchor = { r, c };
    }
    kind = 'cell';
    active = { r, c };
    const nextPage = Math.floor(r / size);
    if (nextPage !== page) {
      page = nextPage;
      render();
    } else {
      applySelection();
    }
    ensureVisible(r, c);
  }

  function hitFromEvent(event) {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (!target) return null;
    const td = target.closest('td');
    if (td && td.dataset.row !== undefined) {
      const r = Number(td.dataset.row);
      const c = Number(td.dataset.col);
      return c === -1 ? { type: 'row', r } : { type: 'cell', r, c };
    }
    const th = target.closest('th');
    if (th && th.dataset.col !== undefined) return { type: 'col', c: Number(th.dataset.col) };
    return null;
  }

  function startEdit(r = active.r, c = active.c) {
    if (!state.sheet.rows.length) {
      notice('There are no rows to edit.');
      return;
    }
    if (editing && !finishEdit(true)) return;
    r = clamp(r, 0, state.sheet.rows.length - 1);
    c = clamp(c, 0, state.sheet.headers.length - 1);
    const targetPage = Math.floor(r / size);
    if (targetPage !== page) {
      page = targetPage;
      render();
    }
    const table = mainTable();
    const cell = table?.querySelector('td.cell[data-row="' + r + '"][data-col="' + c + '"]');
    if (!cell) return;
    active = { r, c };
    anchor = { ...active };
    kind = 'cell';
    applySelection();

    const input = document.createElement('input');
    input.className = 'cellEditor';
    input.type = 'text';
    input.value = state.sheet.rows[r][c];
    input.setAttribute('aria-label', state.sheet.headers[c]);
    cell.replaceChildren(input);
    cell.classList.add('editing');
    editing = { r, c, input, old: input.value };
    input.focus();
    input.select();

    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        finishEdit(true);
        goTo(r + 1, c);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        finishEdit(false);
      } else if (event.key === 'Tab') {
        event.preventDefault();
        const direction = event.shiftKey ? -1 : 1;
        finishEdit(true);
        let nextC = c + direction;
        let nextR = r;
        if (nextC >= columnCount()) { nextC = 0; nextR++; }
        if (nextC < 0) { nextC = columnCount() - 1; nextR--; }
        goTo(nextR, nextC);
      }
      event.stopPropagation();
    });
    input.addEventListener('blur', () => {
      if (editing && editing.input === input) finishEdit(true);
    });
  }

  function finishEdit(save) {
    if (!editing) return true;
    const { r, c, input, old } = editing;
    const value = input.value;
    editing = null;
    if (!save) {
      render();
      return true;
    }
    const s = state.sheet;
    const nextValue = s.types[c] === 'number' ? value.trim() : value;
    if (s.types[c] === 'number' && nextValue !== '' && !numeric.test(nextValue)) {
      notice('Enter a number for ' + s.headers[c] + ', or clear the cell.');
      render();
      startEdit(r, c);
      return false;
    }
    if (nextValue === old) {
      render();
      return true;
    }
    const action = { action: 'edit', column: s.headers[c], row: r, value: nextValue };
    let next;
    try { next = execute(s, action); }
    catch (err) { error(err); render(); return false; }
    commitSheet(next, 'Edit ' + cellRef(r, c), action, { active: { r, c } });
    return true;
  }

  function commitValueBar() {
    if (!valueBarDirty) return false;
    const input = byId('cellValue');
    const s = state.sheet;
    if (!s.rows.length) {
      valueBarDirty = false;
      updateValueBar();
      return false;
    }
    const r = clamp(active.r, 0, s.rows.length - 1);
    const c = clamp(active.c, 0, s.headers.length - 1);
    const nextValue = s.types[c] === 'number' ? input.value.trim() : input.value;
    if (s.types[c] === 'number' && nextValue !== '' && !numeric.test(nextValue)) {
      notice('Enter a number for ' + s.headers[c] + ', or clear the cell.');
      input.focus();
      return false;
    }
    valueBarDirty = false;
    if (nextValue === s.rows[r][c]) {
      updateValueBar();
      return true;
    }
    const action = { action: 'edit', column: s.headers[c], row: r, value: nextValue };
    let next;
    try { next = execute(s, action); }
    catch (err) { error(err); updateValueBar(); return false; }
    commitSheet(next, 'Edit ' + cellRef(r, c), action, { active: { r, c } });
    return true;
  }

  function clearSelection() {
    const s = state.sheet;
    if (!s.rows.length) return;
    const b = bounds();
    let changed = false;
    const rows = s.rows.map((row, ri) => ri >= b.r1 && ri <= b.r2
      ? row.map((value, ci) => {
        if (ci >= b.c1 && ci <= b.c2 && value !== '') {
          changed = true;
          return '';
        }
        return value;
      })
      : row);
    if (!changed) {
      notice('The selected cells are already empty.');
      return;
    }
    commitSheet({ ...s, rows }, 'Clear cells', null, { active: { r: active.r, c: active.c } });
  }

  async function writeClipboard(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch { /* fall through */ }
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }

  async function copySelection() {
    if (!state.sheet.rows.length) return false;
    const b = bounds();
    const lines = [];
    for (let r = b.r1; r <= b.r2; r++) {
      const row = [];
      for (let c = b.c1; c <= b.c2; c++) row.push(state.sheet.rows[r]?.[c] ?? '');
      lines.push(row.join('\t'));
    }
    const ok = await writeClipboard(lines.join('\n'));
    const count = (b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1);
    notice(ok ? 'Copied ' + count + ' cell' + (count === 1 ? '' : 's') + '.' : 'Clipboard access was unavailable.');
    return ok;
  }

  async function cutSelection() {
    if (await copySelection()) clearSelection();
  }

  function splitClipboard(text) {
    const rows = [];
    let row = [];
    let value = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') {
          if (text[i + 1] === '"') { value += '"'; i++; }
          else quoted = false;
        } else value += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === '\t') { row.push(value); value = ''; }
      else if (ch === '\n') { row.push(value); rows.push(row); row = []; value = ''; }
      else value += ch;
    }
    if (value !== '' || row.length) { row.push(value); rows.push(row); }
    return rows;
  }

  function pasteText(text) {
    const s = state.sheet;
    if (!s.headers.length) return;
    const block = splitClipboard(text.replace(/\r\n?/g, '\n'));
    if (!block.length) return;
    const startR = active.r;
    const startC = active.c;
    const width = Math.max(...block.map(row => row.length));
    const usableWidth = Math.min(width, s.headers.length - startC);
    if (width > usableWidth) notice('Extra pasted columns were ignored.');
    const endR = startR + block.length - 1;
    const rows = s.rows.map(row => row.slice());
    while (rows.length <= endR) rows.push(s.headers.map(() => ''));

    for (let i = 0; i < block.length; i++) {
      for (let j = 0; j < Math.min(block[i].length, usableWidth); j++) {
        const c = startC + j;
        const value = block[i][j] ?? '';
        if (s.types[c] === 'number' && value.trim() !== '' && !numeric.test(value.trim())) {
          notice('“' + value.slice(0, 24) + '” is not a number for ' + s.headers[c] + '.');
          return;
        }
      }
    }
    for (let i = 0; i < block.length; i++) {
      for (let j = 0; j < Math.min(block[i].length, usableWidth); j++) {
        const c = startC + j;
        const value = block[i][j] ?? '';
        rows[startR + i][c] = s.types[c] === 'number' ? value.trim() : value;
      }
    }
    commitSheet(
      { ...s, rows },
      'Paste ' + block.length + '×' + usableWidth + ' block',
      null,
      { range: { start: { r: startR, c: startC }, end: { r: Math.min(endR, rows.length - 1), c: startC + usableWidth - 1 } } }
    );
  }

  function sortColumn(c, direction) {
    const s = state.sheet;
    if (!s.rows.length) {
      notice('There are no rows to sort.');
      return;
    }
    c = clamp(c, 0, s.headers.length - 1);
    const action = { action: 'sort', column: s.headers[c], direction };
    let next;
    try { next = execute(s, action); }
    catch (err) { error(err); return; }
    sortState = { c, dir: direction };
    commitSheet(next, 'Sort ' + s.headers[c] + (direction === 'asc' ? ' ascending' : ' descending'), action, { active: { r: 0, c } });
  }

  function cleanColumn() {
    const s = state.sheet;
    if (!s.rows.length) {
      notice('There are no rows to clean.');
      return;
    }
    const c = clamp(active.c, 0, s.headers.length - 1);
    const action = { action: 'clean', column: s.headers[c] };
    let next;
    try { next = execute(s, action); }
    catch (err) { error(err); return; }
    commitSheet(next, 'Clean ' + s.headers[c], action, { active: { r: active.r, c } });
  }

  function changeCase(mode) {
    const s = state.sheet;
    if (!s.rows.length) {
      notice('There are no rows to change.');
      return;
    }
    const c = clamp(active.c, 0, s.headers.length - 1);
    if (s.types[c] !== 'text') {
      notice('Uppercase and lowercase apply to text columns.');
      return;
    }
    const action = { action: 'case', column: s.headers[c], mode };
    let next;
    try { next = execute(s, action); }
    catch (err) { error(err); return; }
    commitSheet(next, (mode === 'upper' ? 'Uppercase ' : 'Lowercase ') + s.headers[c], action, { active: { r: active.r, c } });
  }

  function filterDialog() {
    const s = state.sheet;
    openDialog('Filter rows');
    body.append(el('p', 'Keep only the rows where one column matches a value.'));
    const column = el('select');
    column.setAttribute('aria-label', 'Filter column');
    s.headers.forEach(header => column.append(el('option', header)));
    column.value = s.headers[clamp(active.c, 0, s.headers.length - 1)] || s.headers[0];
    const value = el('input');
    value.className = 'field';
    value.placeholder = 'Value to keep';
    value.setAttribute('aria-label', 'Filter value');
    value.setAttribute('list', 'filterValues');
    const list = el('datalist');
    list.id = 'filterValues';
    const columnLabel = el('label', 'Column');
    columnLabel.append(column);
    const valueLabel = el('label', 'Value');
    valueLabel.append(value);
    body.append(columnLabel, valueLabel, list);

    const fill = () => {
      const c = s.headers.indexOf(column.value);
      const seen = new Set();
      const values = [];
      for (const row of s.rows) {
        const next = row[c] ?? '';
        if (!seen.has(next)) { seen.add(next); values.push(next); }
        if (values.length > 300) break;
      }
      list.replaceChildren(...values.map(next => {
        const option = el('option');
        option.value = next;
        return option;
      }));
      value.value = s.rows[active.r]?.[c] ?? '';
    };
    column.onchange = fill;
    fill();

    const apply = () => {
      const c = s.headers.indexOf(column.value);
      if (c < 0) return;
      const action = { action: 'filter', column: column.value, equals: value.value };
      let next;
      try { next = execute(s, action); }
      catch (err) { error(err); return; }
      close();
      commitSheet(next, 'Filter ' + column.value + ' equals ' + (value.value || '(blank)'), action, { active: { r: 0, c } });
    };
    value.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); apply(); }
    });
    actions.append(button('Cancel', close), button('Apply filter', apply, 'primary'));
  }

  function fileMenu() {
    openDialog('File');
    body.append(el('p', 'Create a new sheet, import data, manage saved copies, or export your workbook.'));
    const list = el('div', undefined, 'fileMenu');
    const add = (title, desc, action) => {
      const b = el('button', undefined, 'fileCard');
      b.type = 'button';
      b.append(el('strong', title), el('small', desc));
      b.onclick = () => { close(); action(); };
      list.append(b);
    };
    add('New blank sheet', 'Start with an empty 3-column editable grid.', () => {
      const blank = parseTable('Column A,Column B,Column C\n,,\n,,\n,,\n,,');
      stack.push(clone(state));
      redoStack.length = 0;
      state = { name: 'Untitled sheet', sheet: blank, sample: false };
      page = 0;
      version++;
      sortState = null;
      valueBarDirty = false;
      active = { r: 0, c: 0 };
      anchor = { ...active };
      kind = 'cell';
      record('New blank sheet');
      render();
      notice('Started a blank sheet.');
    });
    add('Reset to sample data', 'Restore the Shop sales starter dataset.', () => {
      stack.push(clone(state));
      redoStack.length = 0;
      state = { name: 'Shop sales', sheet: parseTable(sample), sample: true };
      page = 0;
      version++;
      sortState = null;
      valueBarDirty = false;
      active = { r: 0, c: 0 };
      anchor = { ...active };
      kind = 'cell';
      record('Reset to sample');
      render();
      notice('Restored Shop sales sample.');
    });
    add('Import CSV or Excel', 'Load a .csv, .xlsx, or pasted table.', () => byId('import').click());
    add('Saved projects', 'Save or reopen full project snapshots.', () => byId('projects').click());
    add('Recipes', 'Save or replay multi-step data recipes.', () => byId('recipes').click());
    add('Export workbook', 'Download as .xlsx, .csv, .docx, or .png.', () => byId('export').click());
    body.append(list);
    actions.append(button('Close', close));
  }

  function addBlankRow() {
    try {
      const action = { action: 'appendRow' };
      const next = execute(state.sheet, action);
      commitSheet(next, 'Add row', action, { active: { r: next.rows.length - 1, c: active.c } });
    } catch (err) { error(err); }
  }

  function addNewColumn() {
    openDialog('Add column');
    const lbl = el('label', 'New column name');
    lbl.htmlFor = 'newColName';
    const inp = el('input');
    inp.id = 'newColName';
    inp.className = 'field';
    inp.maxLength = 60;
    let base = 'Column ' + columnName(state.sheet.headers.length);
    while (state.sheet.headers.some(h => h.toLowerCase() === base.toLowerCase())) base += ' 1';
    inp.value = base;
    const msg = el('p', '', 'err');
    body.append(lbl, inp, msg);
    const submit = () => {
      try {
        const name = inp.value.trim();
        const action = { action: 'appendColumn', name };
        const next = execute(state.sheet, action);
        close();
        commitSheet(next, 'Add column ' + name, action, { active: { r: active.r, c: next.headers.length - 1 } });
      } catch (err) { msg.textContent = err.message; }
    };
    inp.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); submit(); } });
    actions.append(button('Cancel', close), button('Add column', submit, 'primary'));
    inp.focus();
    inp.select();
  }

  function setStudio(open, focus, persist = true) {
    const panel = studio();
    if (!panel) return;
    panel.hidden = !open;
    document.querySelector('main.book')?.classList.toggle('studioHidden', !open);
    byId('toggleStudio')?.setAttribute('aria-expanded', String(open));
    byId('toggleStudio')?.setAttribute('aria-pressed', String(open));
    if (persist) writeSetting('sheetless-studio', open ? 'open' : 'closed');
    if (open && focus) byId('query')?.focus();
  }

  function setGridlines(on) {
    gridlinesOn = on;
    mainTable()?.classList.toggle('no-gridlines', !on);
    byId('gridlines')?.setAttribute('aria-pressed', String(on));
    writeSetting('sheetless-gridlines', on ? 'on' : 'off');
  }

  function showTab(name) {
    document.querySelectorAll('.tabs [data-tab]').forEach(tab => {
      tab.setAttribute('aria-pressed', String(tab.dataset.tab === name));
    });
    document.querySelectorAll('.ribbon [data-panel]').forEach(panel => {
      panel.hidden = panel.dataset.panel !== name;
    });
  }

  /* ---------------------------------------------------------------- wiring */
  const table = mainTable();
  if (table) {
    table.addEventListener('mousedown', event => {
      if (event.button !== 0 || event.target.closest('input')) return;
      const hit = hitFromEvent(event);
      if (!hit) return;
      if (document.activeElement === byId('cellValue') && valueBarDirty) {
        commitValueBar();
        if (valueBarDirty) { event.preventDefault(); return; }
      }
      if (editing && !finishEdit(true)) { event.preventDefault(); return; }
      event.preventDefault();
      grid()?.focus({ preventScroll: true });
      if (hit.type === 'col') {
        kind = 'col';
        active = { r: 0, c: hit.c };
        anchor = { ...active };
      } else if (hit.type === 'row') {
        kind = 'row';
        active = { r: hit.r, c: 0 };
        anchor = { ...active };
      } else {
        kind = 'cell';
        active = { r: hit.r, c: hit.c };
        if (!event.shiftKey || !anchor) anchor = { ...active };
        dragging = true;
      }
      applySelection();
      ensureVisible(active.r, active.c);
    });

    table.addEventListener('mouseover', event => {
      if (!dragging) return;
      const target = event.target instanceof Element ? event.target : event.target?.parentElement;
      const cell = target?.closest('td.cell');
      if (!cell) return;
      const r = Number(cell.dataset.row);
      const c = Number(cell.dataset.col);
      if (r === active.r && c === active.c) return;
      active = { r, c };
      kind = 'cell';
      applySelection();
    });

    table.addEventListener('dblclick', event => {
      if (event.target.closest('input')) return;
      const header = event.target.closest('th.colhead');
      if (header) {
        const c = Number(header.dataset.col);
        const direction = sortState && sortState.c === c && sortState.dir === 'asc' ? 'desc' : 'asc';
        sortColumn(c, direction);
        return;
      }
      const cell = event.target.closest('td.cell');
      if (cell) {
        event.preventDefault();
        startEdit(Number(cell.dataset.row), Number(cell.dataset.col));
      }
    });
  }
  window.addEventListener('mouseup', () => { dragging = false; });

  grid()?.addEventListener('keydown', event => {
    if (editing || isTyping(event.target)) return;
    const key = event.key;
    const extend = event.shiftKey;
    const s = state.sheet;
    if (key === 'ArrowUp') { event.preventDefault(); goTo(active.r - 1, active.c, { extend }); }
    else if (key === 'ArrowDown') { event.preventDefault(); goTo(active.r + 1, active.c, { extend }); }
    else if (key === 'ArrowLeft') { event.preventDefault(); goTo(active.r, active.c - 1, { extend }); }
    else if (key === 'ArrowRight') { event.preventDefault(); goTo(active.r, active.c + 1, { extend }); }
    else if (key === 'Home') {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) goTo(0, 0, { extend });
      else goTo(active.r, 0, { extend });
    } else if (key === 'End') {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) goTo(s.rows.length - 1, s.headers.length - 1, { extend });
      else goTo(active.r, s.headers.length - 1, { extend });
    } else if (key === 'PageUp') { event.preventDefault(); goTo(active.r - size, active.c, { extend }); }
    else if (key === 'PageDown') { event.preventDefault(); goTo(active.r + size, active.c, { extend }); }
    else if (key === 'Enter') { event.preventDefault(); goTo(active.r + (extend ? -1 : 1), active.c); }
    else if (key === 'Tab') {
      event.preventDefault();
      let nextC = active.c + (extend ? -1 : 1);
      let nextR = active.r;
      if (nextC >= s.headers.length) { nextC = 0; nextR++; }
      if (nextC < 0) { nextC = s.headers.length - 1; nextR--; }
      goTo(nextR, nextC);
    } else if (key === 'F2') { event.preventDefault(); startEdit(); }
    else if (key === 'Delete' || key === 'Backspace') { event.preventDefault(); clearSelection(); }
    else if (key === 'Escape') {
      kind = 'cell';
      anchor = { ...active };
      applySelection();
    } else if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'a') {
      event.preventDefault();
      anchor = { r: 0, c: 0 };
      active = { r: Math.max(0, s.rows.length - 1), c: Math.max(0, s.headers.length - 1) };
      kind = 'cell';
      applySelection();
    }
  });

  document.addEventListener('keydown', event => {
    if (modal.open || event.isComposing || isTyping(event.target)) return;
    const gridElement = grid();
    if (!gridElement || !(document.activeElement === gridElement || gridElement.contains(document.activeElement))) return;
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === 'y' || (key === 'z' && event.shiftKey)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      bookRedo();
    } else if (key === 'z') {
      event.preventDefault();
      event.stopImmediatePropagation();
      bookUndo();
    } else if (key === 'c') {
      event.preventDefault();
      event.stopImmediatePropagation();
      copySelection();
    } else if (key === 'x') {
      event.preventDefault();
      event.stopImmediatePropagation();
      cutSelection();
    }
  }, true);

  document.addEventListener('paste', event => {
    if (modal.open || isTyping(event.target)) return;
    const gridElement = grid();
    if (!gridElement || !(document.activeElement === gridElement || gridElement.contains(document.activeElement))) return;
    const text = (event.clipboardData || window.clipboardData)?.getData('text/plain');
    if (!text) return;
    event.preventDefault();
    pasteText(text);
  });

  byId('cellValue')?.addEventListener('focus', () => { valueBarDirty = false; });
  byId('cellValue')?.addEventListener('input', () => { valueBarDirty = true; });
  byId('cellValue')?.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitValueBar();
      if (!valueBarDirty) grid()?.focus({ preventScroll: true });
    } else if (event.key === 'Escape') {
      event.preventDefault();
      valueBarDirty = false;
      updateValueBar();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      commitValueBar();
      if (valueBarDirty) return;
      const direction = event.shiftKey ? -1 : 1;
      let nextC = active.c + direction;
      let nextR = active.r;
      if (nextC >= columnCount()) { nextC = 0; nextR++; }
      if (nextC < 0) { nextC = columnCount() - 1; nextR--; }
      goTo(nextR, nextC);
      grid()?.focus({ preventScroll: true });
    }
  });
  byId('cellValue')?.addEventListener('blur', () => {
    if (!valueBarDirty) return;
    commitValueBar();
    if (valueBarDirty) setTimeout(() => byId('cellValue')?.focus(), 0);
  });

  byId('undo').onclick = bookUndo;
  byId('redo').onclick = bookRedo;
  byId('copy').onclick = () => { copySelection(); };
  byId('edit').onclick = () => startEdit();
  byId('addRow')?.addEventListener('click', addBlankRow);
  byId('addCol')?.addEventListener('click', addNewColumn);
  byId('matchTool')?.addEventListener('click', () => matchDialog());
  byId('fileTab').onclick = fileMenu;
  byId('toggleStudio').onclick = () => setStudio(studio()?.hidden === true, true, true);
  byId('hideStudio').onclick = () => setStudio(false, false, true);
  byId('gridlines').onclick = () => setGridlines(!gridlinesOn);
  byId('sheetNav').onclick = () => { goTo(0, 0); grid()?.focus({ preventScroll: true }); };

  document.querySelectorAll('.tabs [data-tab]').forEach(tab => {
    tab.onclick = () => showTab(tab.dataset.tab);
  });
  document.querySelectorAll('.ribbon [data-op]').forEach(buttonElement => {
    buttonElement.onclick = () => {
      const operation = buttonElement.dataset.op;
      if (operation === 'asc' || operation === 'desc') sortColumn(active.c, operation);
      else if (operation === 'filter') filterDialog();
      else if (operation === 'clean') cleanColumn();
      else if (operation === 'upper' || operation === 'lower') changeCase(operation);
    };
  });

  /* --------------------------------------------------------------- startup */
  let excelFrame;
  window.sheetlessExcel = {
    open(reference = false) {
      if (excelFrame) return;
      window.SheetlessDeck?.collapse?.();
      excelFrame = document.createElement('iframe');
      excelFrame.id = 'excelFrame';
      excelFrame.title = 'Excel workbook editor';
      excelFrame.style.cssText = 'position:fixed;inset:0;width:100%;height:100dvh;border:0;z-index:75;background:var(--bg,#f4f6f4)';
      excelFrame.dataset.formulas = String(reference);
      if (location.protocol === 'file:') {
        const frame = excelFrame;
        const load = document.createElement('script');
        load.src = 'excel-shell.js';
        load.onload = () => {frame.srcdoc = window.sheetlessExcelMarkup;load.remove();};
        load.onerror = () => {window.sheetlessExcel.close();notice('Run npm start from the Sheetless folder to open the workbook editor.');};
        document.head.append(load);
      } else excelFrame.src = 'excel.html' + (reference ? '#formulas' : '');
      document.body.append(excelFrame);
      excelFrame.focus();
    },
    read() { return structuredClone({title:state.name, sheet:state.sheet, excel:state.excel}); },
    apply(sheet, excel) {
      validateSheet(sheet);
      commitSheet(structuredClone(sheet), 'Apply Excel workbook');
      state.excel = structuredClone(excel);
      this.close();
    },
    close() {
      excelFrame?.remove();
      excelFrame = null;
      const openBtn = byId('excelOpen');
      if (openBtn && openBtn.offsetParent !== null) openBtn.focus();
      else grid()?.focus({ preventScroll: true });
    }
  };
  byId('excelOpen').onclick = () => window.sheetlessExcel.open();
  byId('excelFormulas').onclick = () => window.sheetlessExcel.open(true);
  window.sheetlessRoomSource = () => {
    const original = state.sheet;
    const cells = [original.headers, ...original.rows].map(row => row.slice());
    return {title: state.name, cells, save(updated) {
      if (JSON.stringify(updated) === JSON.stringify(cells)) return;
      if (state.sheet !== original) {
        const csv = delimited(updated.map(row => row.map(safeText)), ',');
        saveBlob(new Blob(['\uFEFF'+csv], {type:'text/csv;charset=utf-8'}), 'Meeting worksheet.csv');
        return;
      }
      const rows = updated.slice(1);
      const types = original.types.map((type,c) => type === 'number' && rows.some(row => row[c] && !numeric.test(row[c])) ? 'text' : type);
      commitSheet({...original, headers: updated[0], rows, types}, 'Meeting edits');
    }};
  };
  window.SheetlessWorkbook = {
    newBlank() {
      const blank = parseTable('Column A,Column B,Column C\n,,\n,,\n,,\n,,');
      stack.push(clone(state));
      redoStack.length = 0;
      state = { name: 'Untitled sheet', sheet: blank, sample: false };
      page = 0;
      version++;
      sortState = null;
      valueBarDirty = false;
      active = { r: 0, c: 0 };
      anchor = { ...active };
      kind = 'cell';
      record('New blank sheet');
      render();
      notice('Started a blank sheet.');
    },
    resetSample() {
      stack.push(clone(state));
      redoStack.length = 0;
      state = { name: 'Shop sales', sheet: parseTable(sample), sample: true };
      page = 0;
      version++;
      sortState = null;
      valueBarDirty = false;
      active = { r: 0, c: 0 };
      anchor = { ...active };
      kind = 'cell';
      record('Reset to sample');
      render();
      notice('Restored Shop sales sample.');
    },
    cut: cutSelection,
    clearSelection,
    async paste() {
      try {
        if (navigator.clipboard?.readText) {
          const text = await navigator.clipboard.readText();
          if (text) { pasteText(text); return; }
        }
      } catch { /* clipboard blocked; fall through */ }
      notice('Press Ctrl+V on the worksheet grid to paste from clipboard.');
    },
    autoSum() {
      const s = state.sheet;
      const c = clamp(active.c, 0, s.headers.length - 1);
      const b = bounds();
      const useRange = b.r1 !== b.r2 || b.c1 !== b.c2;
      let total = 0, count = 0;
      if (useRange) {
        for (let r = b.r1; r <= b.r2; r++) {
          for (let col = b.c1; col <= b.c2; col++) {
            const v = s.rows[r]?.[col];
            if (v !== undefined && v !== '' && numeric.test(v)) { total += Number(v); count++; }
          }
        }
      } else {
        for (let r = 0; r < s.rows.length; r++) {
          const v = s.rows[r]?.[c];
          if (v !== undefined && v !== '' && numeric.test(v)) { total += Number(v); count++; }
        }
      }
      if (!count) {
        notice('Select a numeric column or range to calculate AutoSum.');
        return;
      }
      const formatted = Number.isInteger(total) ? String(total) : total.toFixed(2);
      const msg = (useRange ? 'Selection' : s.headers[c]) + ' sum: ' + formatted + ' (' + count + ' values)';
      notice(msg);
      window.SheetlessAppearance?.toast(msg, { title: 'AutoSum', tone: 'success' });
    },
    commit: (sheet, label) => commitSheet(sheet, label)
  };
  showTab('home');
  const savedStudio = readSetting('sheetless-studio', null);
  setStudio(window.innerWidth <= 1040 ? false : savedStudio !== 'closed', false, false);
  setGridlines(gridlinesOn);
  byId('redo').disabled = true;
  render();
  grid()?.focus({ preventScroll: true });
})();
