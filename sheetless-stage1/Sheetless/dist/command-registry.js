'use strict';
(() => {
  const byId = id => document.getElementById(id);

  // Shared SVG icon set (18px crisp line icons, currentColor)
  const SVG = {
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    folder: '<path d="M3 6h6l2 2h10v11H3z"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
    download: '<path d="M12 3v13M7 11l5 5 5-5M4 17v3h16v-3"/>',
    upload: '<path d="M12 16V3M7 8l5-5 5 5M4 15v5h16v-5"/>',
    history: '<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l3 2"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>',
    print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    undo: '<path d="M4 10h10a6 6 0 0 1 0 12M4 10l6-6M4 10l6 6"/>',
    redo: '<path d="M20 10H10a6 6 0 0 0 0 12M20 10l-6-6M20 10l-6 6"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    cut: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.12 15.88M14.47 14.48L20 20M8.12 8.12L12 12"/>',
    paste: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/>',
    edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
    font: '<path d="M4 20L10.5 4h3L20 20M6.5 14h11"/>',
    case: '<path d="M3 17l4-10 4 10M4.5 13.5h5M15 17v-6a2 2 0 0 1 4 0v6M15 14h4"/>',
    sortAsc: '<path d="M11 5h10M11 9h7M11 13h4M6 5v14M3 16l3 3 3-3"/>',
    sortDesc: '<path d="M11 5h4M11 9h7M11 13h10M6 5v14M3 8l3-3 3 3"/>',
    filter: '<path d="M3 4h18l-7 8v6l-4 2v-8z"/>',
    spark: '<path d="M12 3c0 5-3 8-8 8 5 0 8 3 8 8 0-5 3-8 8-8-5 0-8-3-8-8z"/>',
    sum: '<path d="M18 4H6l6 8-6 8h12"/>',
    grid: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
    chart: '<path d="M3 20h18M7 16v-5M12 16V7M17 16v-8"/>',
    palette: '<path d="M12 2a10 10 0 0 0 0 20c1.3 0 2-.8 2-2 0-.5-.2-1-.5-1.4-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.2A4.8 4.8 0 0 0 22 10.5C22 5.8 17.5 2 12 2z"/>',
    match: '<path d="M7 16l-4-4 4-4M3 12h18M17 8l4 4-4 4"/>',
    recipe: '<polygon points="12 2 15 8.5 22 9.3 17 14 18.2 21 12 17.5 5.8 21 7 14 2 9.3 9 8.5 12 2"/>',
    shield: '<path d="M12 3l8 3v6c0 5-5 8-8 10-3-2-8-5-8-10V6z"/><path d="M9 12l2 2 4-4"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    zoomIn: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M11 8v6M8 11h6"/>',
    zoomOut: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M8 11h6"/>',
    fullscreen: '<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/>',
    video: '<rect x="3" y="6" width="12" height="12" rx="2"/><path d="M15 10l6-4v12l-6-4"/>',
    team: '<circle cx="9" cy="7" r="3"/><path d="M3 20v-1a5 5 0 0 1 10 0v1"/><circle cx="17" cy="9" r="2.5"/><path d="M15 20v-1a4 4 0 0 1 6-3.5"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 .5c0 1.5-2.5 2-2.5 3.5M12 17h.01"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>'
  };

  function iconMarkup(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (SVG[name] || SVG.spark) + '</svg>';
  }

  function clickDom(id) {
    const el = byId(id);
    if (el) el.click();
  }

  function runDataOp(op) {
    const btn = document.querySelector('.ribbon [data-op="' + op + '"]');
    if (btn) btn.click();
  }

  function removeDuplicates() {
    if (typeof state === 'undefined' || !state.sheet?.rows?.length) return;
    const s = state.sheet;
    const seen = new Set();
    const kept = [];
    for (const row of s.rows) {
      const sig = JSON.stringify(row);
      if (!seen.has(sig)) {
        seen.add(sig);
        kept.push(row);
      }
    }
    const removed = s.rows.length - kept.length;
    if (!removed) {
      window.SheetlessAppearance?.toast('No duplicate rows found.', { tone: 'info' });
      return;
    }
    if (window.SheetlessWorkbook?.commit) {
      window.SheetlessWorkbook.commit({ ...s, rows: kept }, 'Remove ' + removed + ' duplicate row' + (removed === 1 ? '' : 's'));
    }
  }

  function runQualityCheck() {
    if (typeof state === 'undefined' || !state.sheet) return;
    const s = state.sheet;
    let blanks = 0, whitespace = 0, invalidNums = 0;
    const firstColSeen = new Set();
    let dupIds = 0;
    const numRe = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
    s.rows.forEach(r => {
      const idVal = String(r[0] ?? '').trim();
      if (idVal) {
        if (firstColSeen.has(idVal)) dupIds++;
        else firstColSeen.add(idVal);
      }
      r.forEach((v, ci) => {
        const val = String(v ?? '');
        if (val === '') blanks++;
        if (val !== val.trim()) whitespace++;
        if (s.types[ci] === 'number' && val !== '' && !numRe.test(val)) invalidNums++;
      });
    });
    if (typeof openDialog === 'function') {
      openDialog('Data quality check');
      body.append(
        el('p', s.rows.length + ' rows · ' + s.headers.length + ' columns scanned.'),
        el('p', 'Blank cells: ' + blanks),
        el('p', 'Leading/trailing spaces: ' + whitespace),
        el('p', 'Duplicate first-column keys: ' + dupIds),
        el('p', 'Non-numeric entries in numeric columns: ' + invalidNums)
      );
      actions.append(button('Done', close, 'primary'));
    }
  }

  function showShortcutsModal() {
    if (typeof openDialog !== 'function') {
      window.SheetlessAppearance?.toast('F10/Alt: Toggle menu · Ctrl+/: Search commands · Ctrl+Z/Y: Undo/Redo · F2: Edit cell', { duration: 6000 });
      return;
    }
    openDialog('Keyboard shortcuts');
    const items = [
      ['F10 or Alt', 'Reveal or collapse top Deck menu'],
      ['Ctrl + / or Alt + Q', 'Search all commands'],
      ['Esc', 'Close active submenu, then collapse Deck'],
      ['Arrow keys (in menu)', 'Navigate topics and commands'],
      ['Arrow keys (in grid)', 'Move cell selection (Shift extends range)'],
      ['F2 / Enter', 'Edit active cell / move down'],
      ['Ctrl + Z / Ctrl + Y', 'Undo / Redo'],
      ['Ctrl + C / X / V', 'Copy / Cut / Paste cells']
    ];
    const wrap = el('div', undefined, 'dialogGrid');
    const tbl = el('table');
    const tb = tbl.createTBody();
    for (const [k, d] of items) {
      const tr = tb.insertRow();
      const c1 = tr.insertCell();
      c1.append(el('code', k));
      tr.insertCell().textContent = d;
    }
    wrap.append(tbl);
    body.append(wrap);
    actions.append(button('Close', close, 'primary'));
  }

  function showTeamModal(ctx) {
    if (!ctx.entitlements.canUse('team.workspace')) {
      window.SheetlessAppearance?.toast('Available for Team accounts. Sign in with a Team plan to collaborate and share.', {
        title: 'Team feature locked',
        tone: 'warning'
      });
      return;
    }
    if (typeof openDialog === 'function') {
      openDialog('Team workspace');
      body.append(
        el('p', 'Start a live collaborative meeting room to share your worksheet, annotations, and audio/video with teammates.'),
        el('p', 'Current account: ' + (ctx.user?.name || 'Preview account') + ' (' + ctx.entitlements.label + ')')
      );
      actions.append(
        button('Close', close),
        button('Open Call room', () => { close(); clickDom('meeting'); }, 'primary')
      );
    } else {
      location.href = '/';
    }
  }

  function showSettingsModal(ctx) {
    if (typeof openDialog === 'function') {
      openDialog('Workspace settings');
      const prefs = window.SheetlessAppearance?.get() || {};
      body.append(
        el('p', 'Account: ' + (ctx.user?.name || 'Local workspace') + ' · ' + ctx.entitlements.label),
        el('h3', 'Deck behavior')
      );
      const row = el('div', undefined, 'line');
      for (const [id, label] of [['auto', 'Auto-hide'], ['always', 'Always visible'], ['compact', 'Compact icons']]) {
        const b = button(label, () => {
          window.SheetlessAppearance?.update({ deckBehavior: id });
          row.querySelectorAll('button').forEach(x => x.classList.remove('primary'));
          b.classList.add('primary');
        }, prefs.deckBehavior === id ? 'primary' : 'button');
        row.append(b);
      }
      body.append(row);
      const hintBtn = button('Show first-time discovery hint again', () => {
        try { localStorage.removeItem('sheetless-deck-hint-seen'); } catch {}
        window.SheetlessDeck?.showHint?.();
        close();
      });
      body.append(el('div', undefined, 'line'));
      body.lastChild.append(hintBtn);
      actions.append(
        button('Appearance & Comfort', () => { close(); window.SheetlessAppearance?.openDrawer(); }),
        button('Done', close, 'primary')
      );
    } else {
      window.SheetlessAppearance?.openDrawer();
    }
  }

  // Unified Command Registry ------------------------------------------------
  const COMMANDS = [
    // FILE
    {
      id: 'file.new', label: 'New blank', icon: 'plus', topic: 'File', group: 'Workbook',
      shortcut: '', description: 'Start with a clean 3-column editable grid',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Open a workbook to create a sheet',
      run: () => window.SheetlessWorkbook?.newBlank()
    },
    {
      id: 'file.open', label: 'Open / Import', icon: 'upload', topic: 'File', group: 'Workbook',
      shortcut: '', description: 'Import a CSV, Excel .xlsx, or pasted table',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('import')
    },
    {
      id: 'file.save', label: 'Save / Projects', icon: 'save', topic: 'File', group: 'Workbook',
      shortcut: '', description: 'Save a project snapshot or reopen saved workbooks',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('projects')
    },
    {
      id: 'file.downloadXlsx', label: 'Download .xlsx', icon: 'download', topic: 'File', group: 'Export',
      shortcut: '', description: 'Download formatted Excel workbook',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('downloadExcel')
    },
    {
      id: 'file.export', label: 'Export (.csv / .docx / .png)', icon: 'file', topic: 'File', group: 'Export',
      shortcut: '', description: 'Export as CSV, Word document, PNG, or copy table',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('export')
    },
    {
      id: 'file.history', label: 'Version history', icon: 'history', topic: 'File', group: 'Audit',
      shortcut: '', description: 'Inspect applied changes and timestamps',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('historyNav')
    },
    {
      id: 'file.share', label: 'Share in call', icon: 'share', topic: 'File', group: 'Collaborate',
      shortcut: '', description: 'Present and co-edit this sheet in a team call',
      entitlement: 'team.invite',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('meeting')
    },
    {
      id: 'file.print', label: 'Print', icon: 'print', topic: 'File', group: 'Export',
      shortcut: 'Ctrl+P', description: 'Print the current view or save as PDF',
      enabled: () => true,
      run: () => window.print()
    },
    {
      id: 'file.reset', label: 'Close / Reset sample', icon: 'reset', topic: 'File', group: 'Workbook',
      shortcut: '', description: 'Restore the Shop sales starter workbook',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => window.SheetlessWorkbook?.resetSample()
    },

    // HOME
    {
      id: 'home.undo', label: 'Undo', icon: 'undo', topic: 'Home', group: 'History',
      shortcut: 'Ctrl+Z', description: 'Restore previous workbook state',
      enabled: ctx => ctx.isWorkbookPage && ctx.canUndo, disabledReason: () => 'Nothing to undo',
      run: () => clickDom('undo')
    },
    {
      id: 'home.redo', label: 'Redo', icon: 'redo', topic: 'Home', group: 'History',
      shortcut: 'Ctrl+Y', description: 'Reapply undone change',
      enabled: ctx => ctx.isWorkbookPage && ctx.canRedo, disabledReason: () => 'Nothing to redo',
      run: () => clickDom('redo')
    },
    {
      id: 'home.cut', label: 'Cut', icon: 'cut', topic: 'Home', group: 'Clipboard',
      shortcut: 'Ctrl+X', description: 'Copy and clear selected cell(s)',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasRows, disabledReason: () => 'Select cells in a non-empty sheet',
      run: () => window.SheetlessWorkbook?.cut()
    },
    {
      id: 'home.copy', label: 'Copy', icon: 'copy', topic: 'Home', group: 'Clipboard',
      shortcut: 'Ctrl+C', description: 'Copy selected cell(s) to clipboard',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasRows, disabledReason: () => 'Select cells in a non-empty sheet',
      run: () => clickDom('copy')
    },
    {
      id: 'home.paste', label: 'Paste', icon: 'paste', topic: 'Home', group: 'Clipboard',
      shortcut: 'Ctrl+V', description: 'Paste clipboard table data at active cell',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasClipboardOrPaste, disabledReason: () => 'Copy cells or press Ctrl+V on the grid to paste',
      run: () => window.SheetlessWorkbook?.paste()
    },
    {
      id: 'home.edit', label: 'Edit cell', icon: 'edit', topic: 'Home', group: 'Clipboard',
      shortcut: 'F2', description: 'Edit the active cell inline',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasRows, disabledReason: () => 'No rows to edit',
      run: () => clickDom('edit')
    },
    {
      id: 'home.font', label: 'Font', icon: 'font', topic: 'Home', group: 'Font & Style',
      shortcut: '', description: 'Cycle or pick font family',
      valueLabel: ctx => ({ sans: 'Sans', serif: 'Serif', readable: 'Readable', mono: 'Mono' }[ctx.prefs.font] || 'Sans'),
      dropdown: [
        { id: 'sans', label: 'System Sans' },
        { id: 'serif', label: 'Editorial Serif' },
        { id: 'readable', label: 'Readable Sans' },
        { id: 'mono', label: 'Tabular Mono' }
      ],
      enabled: () => true,
      preview: (val) => { document.documentElement.dataset.font = val; },
      clearPreview: ctx => { document.documentElement.dataset.font = ctx.prefs.font; },
      run: (ctx, val) => window.SheetlessAppearance?.update({ font: val || 'sans' })
    },
    {
      id: 'home.fontSize', label: 'Text size', icon: 'case', topic: 'Home', group: 'Font & Style',
      shortcut: '', description: 'Change base text size',
      valueLabel: ctx => ctx.prefs.fontSize + 'px',
      dropdown: [12, 13, 14, 15, 16, 18].map(n => ({ id: String(n), label: n + 'px' })),
      enabled: () => true,
      preview: val => { document.documentElement.style.setProperty('--font-size-base', val + 'px'); },
      clearPreview: ctx => { document.documentElement.style.setProperty('--font-size-base', ctx.prefs.fontSize + 'px'); },
      run: (ctx, val) => window.SheetlessAppearance?.update({ fontSize: Number(val) || 14 })
    },
    {
      id: 'home.richStyles', label: 'Cell formatting', icon: 'palette', topic: 'Home', group: 'Font & Style',
      shortcut: '', description: 'Open full Excel editor for bold, color, fill, borders, and number formats',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('excelOpen')
    },
    {
      id: 'home.addRow', label: '+ Row', icon: 'plus', topic: 'Home', group: 'Cells',
      shortcut: '', description: 'Append a blank row',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('addRow')
    },
    {
      id: 'home.addCol', label: '+ Column', icon: 'plus', topic: 'Home', group: 'Cells',
      shortcut: '', description: 'Append a new column',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('addCol')
    },
    {
      id: 'home.clear', label: 'Clear cells', icon: 'trash', topic: 'Home', group: 'Cells',
      shortcut: 'Del', description: 'Clear contents of selected cells',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasRows, disabledReason: () => 'No cells selected',
      run: () => window.SheetlessWorkbook?.clearSelection()
    },
    {
      id: 'home.sortAsc', label: 'Sort A→Z', icon: 'sortAsc', topic: 'Home', group: 'Editing',
      shortcut: '', description: 'Sort active column ascending',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasRows, disabledReason: () => 'No rows to sort',
      run: () => runDataOp('asc')
    },
    {
      id: 'home.sortDesc', label: 'Sort Z→A', icon: 'sortDesc', topic: 'Home', group: 'Editing',
      shortcut: '', description: 'Sort active column descending',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasRows, disabledReason: () => 'No rows to sort',
      run: () => runDataOp('desc')
    },
    {
      id: 'home.filter', label: 'Filter', icon: 'filter', topic: 'Home', group: 'Editing',
      shortcut: '', description: 'Filter rows by column value',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasRows, disabledReason: () => 'No rows to filter',
      run: () => runDataOp('filter')
    },
    {
      id: 'home.autosum', label: 'AutoSum', icon: 'sum', topic: 'Home', group: 'Editing',
      shortcut: '', description: 'Calculate sum of active numeric column',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasRows, disabledReason: () => 'No rows to sum',
      run: () => window.SheetlessWorkbook?.autoSum()
    },

    // INSERT
    {
      id: 'insert.row', label: 'Insert row', icon: 'plus', topic: 'Insert', group: 'Structure',
      shortcut: '', description: 'Insert a blank row at the end of the sheet',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('addRow')
    },
    {
      id: 'insert.col', label: 'Insert column', icon: 'plus', topic: 'Insert', group: 'Structure',
      shortcut: '', description: 'Insert a new column',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('addCol')
    },
    {
      id: 'insert.formula', label: 'Insert formula', icon: 'sum', topic: 'Insert', group: 'Calculations',
      shortcut: '', description: 'Browse and insert 510+ Excel formulas',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('excelFormulas')
    },
    {
      id: 'insert.chart', label: 'Chart / BI', icon: 'chart', topic: 'Insert', group: 'Visuals',
      shortcut: '', description: 'Open Business Intelligence charts & sparklines',
      enabled: () => true,
      run: () => { location.href = '/business.html'; }
    },

    // PAGE LAYOUT
    {
      id: 'layout.theme', label: 'Theme', icon: 'palette', topic: 'Page Layout', group: 'Themes',
      shortcut: '', description: 'Switch color theme with live preview',
      valueLabel: ctx => ({ light: 'Light', gray: 'Gray', dark: 'Dark', sepia: 'Sepia', 'high-contrast': 'Contrast' }[ctx.effectiveTheme] || 'Light'),
      dropdown: [
        { id: 'light', label: 'Light' },
        { id: 'gray', label: 'Gray' },
        { id: 'dark', label: 'Dark' },
        { id: 'sepia', label: 'Sepia' },
        { id: 'high-contrast', label: 'High contrast' }
      ],
      enabled: () => true,
      preview: val => { document.documentElement.dataset.theme = val; },
      clearPreview: ctx => { document.documentElement.dataset.theme = ctx.effectiveTheme; },
      run: (ctx, val) => window.SheetlessAppearance?.update({ theme: val, themeSource: 'manual', autoSchedule: false })
    },
    {
      id: 'layout.density', label: 'Density', icon: 'grid', topic: 'Page Layout', group: 'Spacing',
      shortcut: '', description: 'Adjust row and toolbar padding',
      valueLabel: ctx => ({ compact: 'Compact', comfortable: 'Comfort', spacious: 'Spacious' }[ctx.prefs.density] || 'Comfort'),
      dropdown: [
        { id: 'compact', label: 'Compact' },
        { id: 'comfortable', label: 'Comfortable' },
        { id: 'spacious', label: 'Spacious' }
      ],
      enabled: () => true,
      preview: val => { document.documentElement.dataset.density = val; },
      clearPreview: ctx => { document.documentElement.dataset.density = ctx.prefs.density; },
      run: (ctx, val) => window.SheetlessAppearance?.update({ density: val })
    },
    {
      id: 'layout.gridlines', label: 'Gridlines', icon: 'grid', topic: 'Page Layout', group: 'Sheet options',
      shortcut: '', description: 'Show or hide worksheet cell gridlines',
      isToggle: true,
      active: ctx => ctx.gridlinesOn,
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('gridlines')
    },
    {
      id: 'layout.appearance', label: 'All appearance', icon: 'palette', topic: 'Page Layout', group: 'Themes',
      shortcut: '', description: 'Open full Appearance & Eye Comfort drawer',
      enabled: () => true,
      run: () => window.SheetlessAppearance?.openDrawer()
    },

    // FORMULAS
    {
      id: 'formulas.library', label: 'Function library', icon: 'sum', topic: 'Formulas', group: 'Functions',
      shortcut: '', description: 'Search 510+ Excel formulas with syntax and examples',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('excelFormulas')
    },
    {
      id: 'formulas.workbook', label: 'Excel workbook', icon: 'grid', topic: 'Formulas', group: 'Functions',
      shortcut: '', description: 'Open interactive multi-sheet Excel formula engine',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('excelOpen')
    },
    {
      id: 'formulas.studio', label: 'Command studio', icon: 'spark', topic: 'Formulas', group: 'Assistant',
      shortcut: '', description: 'Write plain-English transforms with preview',
      isToggle: true,
      active: ctx => ctx.studioOpen,
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('toggleStudio')
    },
    {
      id: 'formulas.sum', label: 'Calculate total', icon: 'sum', topic: 'Formulas', group: 'Calculations',
      shortcut: '', description: 'Sum active numeric column',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasRows, disabledReason: () => 'No numeric rows available',
      run: () => window.SheetlessWorkbook?.autoSum()
    },

    // DATA
    {
      id: 'data.import', label: 'Import', icon: 'upload', topic: 'Data', group: 'Sources',
      shortcut: '', description: 'Import CSV, Excel .xlsx, or pasted table',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('import')
    },
    {
      id: 'data.match', label: 'Match tables', icon: 'match', topic: 'Data', group: 'Sources',
      shortcut: '', description: 'Join two sheets by a matching key column',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('matchTool')
    },
    {
      id: 'data.recipes', label: 'Recipes', icon: 'recipe', topic: 'Data', group: 'Automation',
      shortcut: '', description: 'Save and replay multi-step transforms',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('recipes')
    },
    {
      id: 'data.sortAsc', label: 'Sort A→Z', icon: 'sortAsc', topic: 'Data', group: 'Sort & Filter',
      shortcut: '', description: 'Sort selected column ascending',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasRows, disabledReason: () => 'No rows to sort',
      run: () => runDataOp('asc')
    },
    {
      id: 'data.filter', label: 'Filter', icon: 'filter', topic: 'Data', group: 'Sort & Filter',
      shortcut: '', description: 'Filter rows by column value',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasRows, disabledReason: () => 'No rows to filter',
      run: () => runDataOp('filter')
    },
    {
      id: 'data.clean', label: 'Clean spaces', icon: 'spark', topic: 'Data', group: 'Data tools',
      shortcut: '', description: 'Trim leading and trailing spaces',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasRows, disabledReason: () => 'No rows to clean',
      run: () => runDataOp('clean')
    },
    {
      id: 'data.upper', label: 'Uppercase', icon: 'case', topic: 'Data', group: 'Data tools',
      shortcut: '', description: 'Convert active text column to UPPERCASE',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasRows && ctx.activeColIsText, disabledReason: () => 'Select a text column',
      run: () => runDataOp('upper')
    },
    {
      id: 'data.lower', label: 'Lowercase', icon: 'case', topic: 'Data', group: 'Data tools',
      shortcut: '', description: 'Convert active text column to lowercase',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasRows && ctx.activeColIsText, disabledReason: () => 'Select a text column',
      run: () => runDataOp('lower')
    },
    {
      id: 'data.dedupe', label: 'Remove duplicates', icon: 'trash', topic: 'Data', group: 'Data tools',
      shortcut: '', description: 'Remove exact duplicate rows from the sheet',
      enabled: ctx => ctx.isWorkbookPage && ctx.hasRows, disabledReason: () => 'No rows to deduplicate',
      run: removeDuplicates
    },

    // REVIEW
    {
      id: 'review.quality', label: 'Data quality', icon: 'shield', topic: 'Review', group: 'Audit',
      shortcut: '', description: 'Scan sheet for blanks, whitespace, and duplicate keys',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: runQualityCheck
    },
    {
      id: 'review.history', label: 'Change history', icon: 'history', topic: 'Review', group: 'Audit',
      shortcut: '', description: 'View session audit log',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('historyNav')
    },
    {
      id: 'review.bi', label: 'Business intelligence', icon: 'chart', topic: 'Review', group: 'Analytics',
      shortcut: '', description: 'Open Business Intelligence & Power BI reports',
      enabled: () => true,
      run: () => { location.href = '/business.html'; }
    },

    // VIEW
    {
      id: 'view.gridlines', label: 'Gridlines', icon: 'grid', topic: 'View', group: 'Show',
      shortcut: '', description: 'Toggle cell borders',
      isToggle: true,
      active: ctx => ctx.gridlinesOn,
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('gridlines')
    },
    {
      id: 'view.studio', label: 'Command studio', icon: 'spark', topic: 'View', group: 'Panels',
      shortcut: '', description: 'Toggle right-hand Command studio drawer',
      isToggle: true,
      active: ctx => ctx.studioOpen,
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('toggleStudio')
    },
    {
      id: 'view.zoomOut', label: 'Zoom out', icon: 'zoomOut', topic: 'View', group: 'Zoom',
      shortcut: '', description: 'Decrease grid zoom by 10%',
      enabled: ctx => ctx.isWorkbookPage && ctx.zoom > 80, disabledReason: () => 'Minimum zoom (80%) reached',
      run: () => window.SheetlessDeck?.adjustZoom(-10)
    },
    {
      id: 'view.zoomReset', label: '100%', icon: 'search', topic: 'View', group: 'Zoom',
      shortcut: '', description: 'Reset worksheet zoom to 100%',
      valueLabel: ctx => ctx.zoom + '%',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => window.SheetlessDeck?.setZoom(100)
    },
    {
      id: 'view.zoomIn', label: 'Zoom in', icon: 'zoomIn', topic: 'View', group: 'Zoom',
      shortcut: '', description: 'Increase grid zoom by 10%',
      enabled: ctx => ctx.isWorkbookPage && ctx.zoom < 150, disabledReason: () => 'Maximum zoom (150%) reached',
      run: () => window.SheetlessDeck?.adjustZoom(10)
    },
    {
      id: 'view.focus', label: 'Focus mode', icon: 'eye', topic: 'View', group: 'Distraction-free',
      shortcut: '', description: 'Dim non-essential UI chrome',
      isToggle: true,
      active: ctx => ctx.prefs.focus,
      enabled: () => true,
      run: ctx => window.SheetlessAppearance?.update({ focus: !ctx.prefs.focus })
    },
    {
      id: 'view.fullscreen', label: 'Full screen', icon: 'fullscreen', topic: 'View', group: 'Distraction-free',
      shortcut: 'F11', description: 'Toggle browser full screen mode',
      isToggle: true,
      active: () => Boolean(document.fullscreenElement),
      enabled: () => Boolean(document.documentElement.requestFullscreen),
      disabledReason: () => 'Fullscreen unavailable in this browser',
      run: async () => {
        if (document.fullscreenElement) await document.exitFullscreen?.();
        else await document.documentElement.requestFullscreen?.();
      }
    },
    {
      id: 'view.present', label: 'Present', icon: 'video', topic: 'View', group: 'Share',
      shortcut: '', description: 'Present live worksheet in a call room',
      entitlement: 'present.broadcast',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Available on Workbook view',
      run: () => clickDom('meeting')
    },

    // HELP
    {
      id: 'help.search', label: 'Search commands', icon: 'search', topic: 'Help', group: 'Discovery',
      shortcut: 'Ctrl+/', description: 'Focus the Deck command search box',
      enabled: () => true,
      run: () => window.SheetlessDeck?.focusSearch()
    },
    {
      id: 'help.shortcuts', label: 'Shortcuts', icon: 'help', topic: 'Help', group: 'Discovery',
      shortcut: '', description: 'View keyboard shortcuts',
      enabled: () => true,
      run: showShortcutsModal
    },
    {
      id: 'help.pip', label: 'Ask Pip', icon: 'spark', topic: 'Help', group: 'Support',
      shortcut: '', description: 'Ask the Sheetless spreadsheet guide',
      enabled: () => Boolean(byId('petLaunch')) || typeof openDialog === 'function',
      run: () => {
        if (byId('petLaunch')) clickDom('petLaunch');
        else showShortcutsModal();
      }
    },

    // HOME HUB COMMANDS (also directly indexed for Command Search & Home mode)
    {
      id: 'hub.workbooks', label: 'Workbooks', icon: 'grid', topic: 'Workbooks', group: 'Workspace',
      shortcut: '', description: 'Open interactive spreadsheet workspace',
      enabled: () => true,
      run: () => { if (location.pathname !== '/') location.href = '/'; else window.SheetlessDeck?.closeTopic(); }
    },
    {
      id: 'hub.projects', label: 'Saved projects', icon: 'folder', topic: 'Workbooks', group: 'Workspace',
      shortcut: '', description: 'Open or save named workbooks',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Switch to Workbooks to open saved projects',
      run: () => clickDom('projects')
    },
    {
      id: 'hub.excel', label: 'Excel workbook', icon: 'file', topic: 'Workbooks', group: 'Workspace',
      shortcut: '', description: 'Open multi-sheet Excel formula engine',
      enabled: ctx => ctx.isWorkbookPage, disabledReason: () => 'Switch to Workbooks to open Excel editor',
      run: () => clickDom('excelOpen')
    },
    {
      id: 'hub.dashboards', label: 'Dashboards', icon: 'chart', topic: 'Dashboards', group: 'Analytics',
      shortcut: '', description: 'Open Business Intelligence dashboards',
      enabled: () => true,
      run: () => { if (!location.pathname.includes('business')) location.href = '/business.html'; else window.SheetlessDeck?.closeTopic(); }
    },
    {
      id: 'hub.present', label: 'Present', icon: 'video', topic: 'Present', group: 'Live',
      shortcut: '', description: 'Present live worksheet to your team',
      entitlement: 'present.broadcast',
      enabled: () => true,
      run: () => { if (byId('meeting')) clickDom('meeting'); else location.href = '/'; }
    },
    {
      id: 'hub.powerbi', label: 'Power BI', icon: 'chart', topic: 'Power BI', group: 'Analytics',
      shortcut: '', description: 'Explore 17 Business Intelligence analytics modules',
      enabled: () => true,
      run: () => { location.href = '/business.html'; }
    },
    {
      id: 'hub.calling', label: 'Calling', icon: 'video', topic: 'Calling', group: 'Live',
      shortcut: '', description: 'Start or join a voice & video workbook call',
      entitlement: 'calling.host',
      enabled: () => true,
      run: () => { if (byId('meeting')) clickDom('meeting'); else location.href = '/'; }
    },
    {
      id: 'hub.team', label: 'Team', icon: 'team', topic: 'Team', group: 'Collaboration',
      shortcut: '', description: 'Team collaboration, shared calls, and invites',
      entitlement: 'team.workspace',
      enabled: () => true,
      run: ctx => showTeamModal(ctx)
    },
    {
      id: 'hub.appearance', label: 'Appearance', icon: 'palette', topic: 'Appearance', group: 'Personalize',
      shortcut: '', description: 'Customize theme, accent, fonts, and eye comfort',
      enabled: () => true,
      run: () => window.SheetlessAppearance?.openDrawer()
    },
    {
      id: 'hub.settings', label: 'Settings', icon: 'settings', topic: 'Settings', group: 'Preferences',
      shortcut: '', description: 'Configure Deck behavior, account, and workspace defaults',
      enabled: () => true,
      run: ctx => showSettingsModal(ctx)
    }
  ];

  const WORKBOOK_TOPICS = ['File', 'Home', 'Insert', 'Page Layout', 'Formulas', 'Data', 'Review', 'View', 'Help'];
  const HOME_TOPICS = ['Workbooks', 'Dashboards', 'Present', 'Power BI', 'Calling', 'Team', 'Appearance', 'Settings'];

  window.SheetlessCommands = {
    COMMANDS,
    WORKBOOK_TOPICS,
    HOME_TOPICS,
    iconMarkup,
    byTopic(topic) {
      return COMMANDS.filter(c => c.topic === topic);
    },
    search(query) {
      const q = String(query || '').trim().toLowerCase();
      if (!q) return [];
      return COMMANDS.filter(c =>
        (c.label + ' ' + c.topic + ' ' + c.group + ' ' + c.description).toLowerCase().includes(q)
      );
    }
  };
})();
