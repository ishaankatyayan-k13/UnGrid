'use strict';
const $ = id => document.getElementById(id);
const { parseTable, interpret, execute, safeText } = SheetEngine;
const paths = {
  video: 'M3 6h12v12H3z M15 10l6-4v12l-6-4',
  mic: 'M9 5a3 3 0 016 0v6a3 3 0 01-6 0z M5 11a7 7 0 0014 0 M12 18v4',
  grid: 'M3 4h18v16H3z M3 9h18 M9 9v11',
  history: 'M3 10a9 9 0 1 1 2 8 M3 4v6h6 M12 7v6l4 2',
  shield: 'M12 3l8 3v6c0 5-5 8-8 10-3-2-8-5-8-10V6z M8 12l3 3 5-6',
  panel: 'M3 4h18v16H3z M9 4v16',
  upload: 'M12 16V3 M7 8l5-5 5 5 M4 15v5h16v-5',
  download: 'M12 3v13 M7 11l5 5 5-5 M4 16v5h16v-5',
  spark: 'M11 3c0 5-3 8-8 8 5 0 8 3 8 8 0-5 3-8 8-8-5 0-8-3-8-8z M19 2v5 M16.5 4.5h5',
  terminal: 'M4 6l6 6-6 6 M12 18h8',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  undo: 'M4 10h10a6 6 0 0 1 0 12 M4 10l6-6 M4 10l6 6',
  folder: 'M3 6h6l2 2h10v11H3z'
};
document.querySelectorAll('[data-icon]').forEach(el => {
  el.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + paths[el.dataset.icon] + '"/></svg>';
});
const sample = 'Order ID,Customer,Region,Product,Amount,Status\n' + [
  'SO-1048,Olive Market,North,Cotton tote,48.00,Paid',
  'SO-1047,Cedar Goods,West,Ceramic mug,72.50,Paid',
  'SO-1046,Juniper Shop,East,Linen apron,36.00,Pending',
  'SO-1045,Willow & Co.,South,Tea towel,54.00,Paid',
  'SO-1044,Olive Market,North,Stoneware bowl,96.00,Paid',
  'SO-1043,Maple Trading,West,Glass carafe,64.00,Refunded',
  'SO-1042,Cedar Goods,West,Cotton tote,48.00,Pending',
  'SO-1041,Juniper Shop,East,Ceramic mug,29.00,Paid',
  'SO-1040,Willow & Co.,South,Linen apron,72.00,Paid',
  'SO-1039,Olive Market,North,Tea towel,27.00,Pending',
  'SO-1038,Maple Trading,West,Stoneware bowl,32.00,Paid',
  'SO-1037,Alder Supply,North,Glass carafe,128.00,Paid'
].join('\n');
let state = { name: 'Shop sales', sheet: parseTable(sample), sample: true };
let stack = [], redoStack = [], audit = [], page = 0, version = 0, request = 0;
const size = 25;
const el = (tag, txt, cls) => {
  const e = document.createElement(tag);
  if (txt !== undefined) e.textContent = txt;
  if (cls) e.className = cls;
  return e;
};
function button(label, fn, cls = 'button') {
  const b = el('button', label, cls);
  b.type = 'button';
  b.onclick = fn;
  return b;
}
function fillGrid(table, s, start, end) {
  table.replaceChildren();
  const head = table.createTHead().insertRow();
  head.append(el('th', '#'));
  s.headers.forEach((h, i) => {
    const cell = el('th');
    cell.append(el('span', s.types[i] === 'number' ? '#' : 'Aa', 'type'), document.createTextNode(h));
    head.append(cell);
  });
  const body = table.createTBody();
  s.rows.slice(start, end).forEach((r, k) => {
    const tr = body.insertRow();
    tr.append(el('td', String(start + k + 1)));
    r.forEach((v, i) => {
      const td = el('td');
      if (s.types[i] === 'number') td.className = 'num';
      if (s.headers[i].toLowerCase() === 'status' && ['paid', 'pending', 'refunded'].includes(v.toLowerCase())) {
        td.append(el('span', v, 'pill ' + v.toLowerCase()));
      } else td.textContent = v;
      tr.append(td);
    });
  });
  if (!s.rows.length) {
    const td = body.insertRow().insertCell();
    td.colSpan = s.headers.length + 1;
    const box = el('div', undefined, 'emptyState');
    box.innerHTML = '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="10" y="14" width="44" height="36" rx="6"/><path d="M10 25h44M24 25v25M40 25v25"/></svg>';
    box.append(el('strong', 'No rows in this view'), el('p', 'Import a sheet, add a blank row, or undo your last filter.'));
    td.append(box);
  }
}
function render() {
  const s = state.sheet, start = page * size;
  $('filename').textContent = state.name;
  const badge = $('sampleBadge');
  if (badge) badge.hidden = !state.sample;
  $('sheetNav').textContent = state.name;
  $('filemeta').textContent = (state.sample ? 'Sample data · ' : '') + s.rows.length + ' rows · ' + s.headers.length + ' columns';
  fillGrid($('table'), s, start, start + size);
  if (window.paintWorkbook) window.paintWorkbook();
  $('range').textContent = s.rows.length ? 'Showing ' + (start + 1) + '–' + Math.min(start + size, s.rows.length) + ' of ' + s.rows.length + ' rows' : '0 rows';
  $('undo').disabled = !stack.length;
  if ($('redo')) $('redo').disabled = !redoStack.length;
  $('prev').disabled = page === 0;
  $('next').disabled = start + size >= s.rows.length;
  $('navCount').textContent = audit.length;
  const category = s.headers.find(h => h.toLowerCase() === 'region') || s.headers[0];
  const amount = s.headers[s.types.indexOf('number')];
  const group = s.headers.find(h => h.toLowerCase() === 'customer') || category;
  const region = s.rows.find(r => r[s.headers.indexOf(category)] !== '')?.[s.headers.indexOf(category)];
  const options = [];
  if (state.sample && region && region.length < 40) options.push(['Filter ' + category, 'filter ' + category + ' equals ' + region]);
  if (amount) options.push(['Total by ' + group.toLowerCase(), 'total ' + amount + ' by ' + group], ['Sort ' + amount.toLowerCase(), 'sort ' + amount + ' descending']);
  else options.push(['Sort ' + category, 'sort ' + category], ['Clean spaces', 'clean']);
  const textColumn = s.headers[s.types.indexOf('text')];
  if (textColumn) options.push(['Change capitalization', 'convert ' + textColumn + ' to uppercase']);
  $('suggestions').replaceChildren(...options.map(([, q]) => button(q.charAt(0).toUpperCase() + q.slice(1), () => {
    $('query').value = q;
    $('query').focus();
  })));
}
const modal = $('modal'), body = $('modalBody'), actions = $('modalActions');
function openDialog(title) {
  $('modalTitle').textContent = title;
  body.replaceChildren();
  actions.replaceChildren();
  if (!modal.open) modal.showModal();
}
function close() { modal.close(); }
document.querySelector('.close').onclick = close;
function notice(t) { $('status').textContent = t || 'Ready'; }
function error(e) {
  openDialog('Check your input');
  body.append(el('p', e.message, 'err'));
  actions.append(button('Close', close));
}
function record(label) { audit.push({ label, time: new Date().toLocaleTimeString() }); }
function applyState(next, label, msg = 'Applied. Use Undo to restore the previous view.') {
  stack.push(state);
  redoStack.length = 0;
  state = next;
  page = 0;
  version++;
  record(label);
  render();
  notice(msg);
  window.SheetlessAppearance?.toast(label, { tone: 'success', duration: 2600 });
}
function preview(next, label, detail) {
  openDialog('Preview change');
  body.append(
    el('h3', label),
    el('p', detail),
    el('p', state.sheet.rows.length + ' rows before · ' + next.sheet.rows.length + ' rows after · ' + next.sheet.headers.length + ' resulting columns')
  );
  const div = el('div', undefined, 'dialogGrid'), table = el('table');
  fillGrid(table, next.sheet, 0, 25);
  div.append(table);
  body.append(div);
  if (next.sheet.rows.length > 25) body.append(el('small', 'Preview shows the first 25 resulting rows.'));
  actions.append(
    button('Cancel', close),
    button('Apply', () => {
      close();
      applyState(next, label);
    }, 'primary')
  );
}
function describe(a) {
  if (a.action === 'convert') return 'Convert ' + a.column + ' to ' + a.type + '.';
  if (a.action === 'appendRow') return 'Insert a blank row.';
  if (a.action === 'appendColumn') return 'Insert the column ' + a.name + '.';
  if (a.action === 'case') return 'Convert ' + a.column + ' to ' + a.mode + 'case.';
  if (a.action === 'edit') return 'Edit ' + a.column + ' in data row ' + (a.row + 1) + '.';
  if (a.action === 'match') return 'Match ' + a.column + ' with ' + a.by + ' from ' + a.name + '.';
  if (a.action === 'group') return 'Sum ' + a.column + ' for each distinct ' + a.by + '. Empty amounts count as zero.';
  if (a.action === 'clean') return 'Trim leading and trailing whitespace in ' + (a.column === '*' ? 'all text columns' : a.column) + '.';
  if (a.action === 'sort') return 'Order rows by ' + a.column + ' ' + (a.direction === 'asc' ? 'ascending' : 'descending') + '. Blank values appear last.';
  return 'Keep rows where ' + a.column + ' equals “' + a.equals + '”, ignoring case and outer spaces.';
}
let modelEnabled = false;
$('commandForm').onsubmit = async e => {
  e.preventDefault();
  const q = $('query').value.trim();
  if (!q) {
    $('query').focus();
    notice('Enter a command or choose a suggestion.');
    return;
  }
  const base = version, id = ++request;
  try {
    if (/^match\b/i.test(q)) { matchDialog(); return; }
    let a;
    try { a = interpret(q, state.sheet); } catch (err) { if (!modelEnabled) throw err; }
    if (!a && modelEnabled) {
      notice('Interpreting command…');
      const r = await fetch('./api/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: q, columns: state.sheet.headers.map((name, i) => ({ name, type: state.sheet.types[i] })) })
      });
      if (!r.ok) throw Error('The local model could not interpret this command. Check that Ollama is running, or restart Sheetless without SHEETLESS_MODEL to use built-in commands.');
      a = await r.json();
    }
    if (id !== request || base !== version || modal.open) return;
    if (!['filter', 'clean', 'sort', 'group', 'case', 'convert'].includes(a?.action)) {
      throw Error('Use filter, sort, total, convert, clean, or match followed by your column names.');
    }
    const result = execute(state.sheet, a);
    notice('');
    preview({ ...state, original: state.original || state.sheet, steps: [...(state.steps || []), a], sheet: result }, q, describe(a));
  } catch (err) {
    if (id === request && base === version && !modal.open) {
      notice('');
      error(err);
    }
  }
};
$('query').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $('commandForm').requestSubmit();
  }
});
function undo() {
  if (!stack.length) return;
  redoStack.push(state);
  state = stack.pop();
  version++;
  page = 0;
  record('Undo');
  render();
  notice('Previous view restored.');
}
function redo() {
  if (!redoStack.length) return;
  stack.push(state);
  state = redoStack.pop();
  version++;
  page = 0;
  record('Redo');
  render();
  notice('Change reapplied.');
}
$('undo').onclick = undo;
if ($('redo')) $('redo').onclick = redo;
$('historyNav').onclick = () => {
  openDialog('Change history');
  if (!audit.length && !state.savedHistory?.length) {
    body.append(el('p', 'Applied changes and undos will appear here during this session.'));
  }
  for (const a of [...(state.savedHistory || []), ...audit].reverse()) {
    const d = el('div', a.label, 'log');
    d.append(el('small', a.time));
    body.append(d);
  }
  actions.append(button('Done', close, 'primary'));
};
$('sheetNav').onclick = () => $('query').focus();
$('prev').onclick = () => { page--; render(); };
$('next').onclick = () => { page++; render(); };
function openImportDialog() {
  openDialog('Import data');
  const file = el('input');
  file.type = 'file';
  file.accept = '.csv,.xlsx,text/csv';
  file.id = 'csvFile';
  const label = el('label', 'Choose a CSV or Excel workbook with headers');
  label.htmlFor = file.id;
  const paste = el('textarea');
  paste.id = 'paste';
  paste.placeholder = 'Paste a table with its header row';
  const pl = el('label', 'Or paste tab-separated spreadsheet cells');
  pl.htmlFor = paste.id;
  const feedback = el('p', '', 'err');
  feedback.setAttribute('role', 'alert');
  body.append(label, file, pl, paste, feedback);
  const go = button('Preview import', async () => {
    const runImport = async () => {
      try {
        const f = file.files[0];
        if (f && paste.value) throw Error('Choose one source. Clear the pasted text or deselect the file.');
        if (!f && !paste.value) throw Error('Choose a CSV file or paste a table first.');
        if (f?.size > 4000000) throw Error('Split the CSV into files under 4 MB.');
        let sheet;
        if (f && /\.xlsx$/i.test(f.name)) sheet = await importExcel(await f.arrayBuffer());
        else {
          const input = f ? new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer()) : paste.value;
          sheet = parseTable(input, f ? ',' : '\t');
        }
        if (!modal.open || !file.isConnected) return;
        const name = f ? f.name : 'Pasted table';
        preview({ sheet, name, sample: false }, 'Import ' + name, 'This table will replace the current view. Undo restores it.');
      } catch (err) {
        feedback.textContent = err instanceof TypeError ? 'Save your CSV as UTF-8 and try again.' : err.message;
      }
    };
    if (window.SheetlessDeck?.withLock) await window.SheetlessDeck.withLock('import-data', runImport);
    else await runImport();
  }, 'primary');
  actions.append(button('Cancel', close), go);
}
$('import').onclick = openImportDialog;
$('export').onclick = () => {
  try {
    const url = URL.createObjectURL(makeWorkbook(state.sheet, safeText)), link = el('a');
    link.href = url;
    link.download = state.name.replace(/\.csv$/i, '') + '.xlsx';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    notice('Exported ' + state.sheet.rows.length + ' rows to Excel.');
    window.SheetlessAppearance?.toast('Exported ' + state.sheet.rows.length + ' rows to Excel.', { tone: 'success' });
  } catch (err) { error(err); }
};
document.addEventListener('keydown', e => {
  if (modal.open || e.isComposing) return;
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);
  if (!typing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  } else if (!typing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
  } else if (!typing && e.key === '/' && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    $('query').focus();
  }
});
render();
