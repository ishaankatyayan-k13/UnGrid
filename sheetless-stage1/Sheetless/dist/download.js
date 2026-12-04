// Both workbook surfaces use the same projection and explicit cell types.
// Text imported from a table never becomes a formula through inference.
window.ExcelDownload = (() => {
const numeric = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
function worksheet(name, rows, types) {
  const id = crypto.randomUUID(),
    cellData = {};
  rows.forEach((row, r) => {
    cellData[r] = {};
    row.forEach((v, c) => {
      if (v !== "")
        cellData[r][c] =
          r > 0 && types[c] === "number" && numeric.test(v)
            ? { v: Number(v), t: 2 }
            : { v, t: 1 };
    });
  });
  return {
    id,
    name,
    rowCount: Math.max(1000, rows.length + 10),
    columnCount: Math.max(26, rows[0].length + 2),
    cellData,
  };
}
function project(sheet) {
  let height = 1,
    width = 1;
  for (const [r, row] of Object.entries(sheet.cellData || {}))
    for (const [c, cell] of Object.entries(row || {})) {
      if (cell && (cell.v != null || cell.f || cell.p)) {
        height = Math.max(height, +r + 1);
        width = Math.max(width, +c + 1);
      }
    }
  if (height > 50001 || width > 256 || height * width > 750000)
    throw Error(
      "The active sheet exceeds the workspace limit. Download XLSX or select a smaller sheet to apply.",
    );
  const data = Array.from({ length: height }, (_, r) =>
    Array.from({ length: width }, (_, c) => {
      const cell = sheet.cellData?.[r]?.[c];
      return String(cell?.p?.body?.dataStream?.trimEnd() ?? cell?.v ?? "");
    }),
  );
  const used = new Set(),
    headers = data.shift().map((v, c) => {
      const base = v.trim() || "Column " + XLSX.utils.encode_col(c);
      let key = base,
        i = 2;
      while (used.has(key.toLowerCase())) key = base + " " + i++;
      used.add(key.toLowerCase());
      return key;
    });
  const types = headers.map((_, c) =>
    data.some((r) => r[c] !== "") &&
    data.every(
      (r, i) =>
        r[c] === "" ||
        (numeric.test(r[c]) && sheet.cellData?.[i + 1]?.[c]?.t !== 1),
    )
      ? "number"
      : "text",
  );
  return { headers, types, rows: data };
}
function fromWorkspace(source, report = () => {}) {
  const rows = [source.sheet.headers, ...source.sheet.rows];
  const saved = source.excel;
  if (saved?.book?.sheets?.[saved.active]) {
    const book = saved.book,
      previous = project(book.sheets[saved.active]);
    if (
      JSON.stringify([previous.headers, ...previous.rows]) ===
      JSON.stringify(rows)
    )
      return saved;
    let name = "Workspace",
      n = 2;
    const names = new Set(
      Object.values(book.sheets).map((s) => s.name.toLowerCase()),
    );
    while (names.has(name.toLowerCase())) name = "Workspace " + n++;
    const fresh = worksheet(name, rows, source.sheet.types);
    book.sheets[fresh.id] = fresh;
    book.sheetOrder.push(fresh.id);
    report(
      "Workspace changes opened on " +
        name +
        ". Your earlier formulas remain on their original sheet.",
    );
    return { book, active: fresh.id };
  }
  const sheet = worksheet("Sheet1", rows, source.sheet.types);
  return {
    book: {
      id: crypto.randomUUID(),
      name: source.title,
      sheetOrder: [sheet.id],
      sheets: { [sheet.id]: sheet },
    },
    active: sheet.id,
  };
}
function checkSize(sheets) {
  let bytes = 0;
  for (const sheet of sheets) {
    for (const row of sheet) {
      for (const cell of row) {
        bytes += 30 + String(cell?.v ?? cell ?? '').length * 2 + (cell?.f?.length || 0) * 2;
      }
      if (bytes > limit) throw Error('This export is too large. Split the workbook and retry.');
    }
  }
}
function* workbookRows(sheet) {
  for (const row of Object.values(sheet.cellData || {})) yield Object.values(row || {});
}
function encodeBook(data) {
  checkSize(data.sheetOrder.map(id => workbookRows(data.sheets[id])));
  const out = XLSX.utils.book_new();
  for (const id of data.sheetOrder) {
    const s = data.sheets[id],
      ws = {};
    let maxR = 0,
      maxC = 0;
    for (const [r, row] of Object.entries(s.cellData || {}))
      for (const [c, v] of Object.entries(row || {})) {
        if (!v || (v.v == null && !v.f && !v.p)) continue;
        const value = v.p?.body?.dataStream?.trimEnd() ?? v.v;
        const type = v.t === 3 ? "b" : typeof value === "number" ? "n" : "s";
        const cell = { t: type, v: type === "b" ? !!value : (value ?? "") };
        if (v.f) cell.f = v.f.replace(/^=/, "");
        const style = typeof v.s === "string" ? data.styles?.[v.s] : v.s;
        if (style?.n?.pattern) cell.z = style.n.pattern;
        ws[XLSX.utils.encode_cell({ r: +r, c: +c })] = cell;
        maxR = Math.max(maxR, +r);
        maxC = Math.max(maxC, +c);
      }
    ws["!merges"] = (s.mergeData || []).map((m) => ({
      s: { r: m.startRow, c: m.startColumn },
      e: { r: m.endRow, c: m.endColumn },
    }));
    ws["!ref"] = XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: maxR, c: maxC },
    });
    XLSX.utils.book_append_sheet(out, ws, s.name);
  }
  return new Blob([XLSX.write(out, {type:'array', bookType:'xlsx', compression:true})], {type: mime});
}
const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const limit = 32 * 1024 * 1024;
const filename = () => 'Ecommerce_Report_' + new Date().toISOString().slice(0,10) + '.xlsx';

async function deliver(control, make, direct) {
  if (control.disabled) return;
  const doc = control.ownerDocument;
  const label = control.querySelector('[data-label]') || control;
  let status = control.nextElementSibling;
  if (!status?.classList.contains('download-status')) {
    status = doc.createElement('span');
    status.className = 'download-status';
    status.setAttribute('role','status');
    control.after(status);
  }
  status.replaceChildren();
  label.textContent = 'Preparing your file...';
  control.disabled = true;
  const update = text => { status.textContent = text; };
  try {
    // Give Chrome a frame to paint the disabled state before serialization.
    await new Promise(resolve => setTimeout(resolve, 30));
    const blob = await make(update);
    if (!blob.size || blob.size > limit) throw Error('Choose a workbook smaller than 32 MB.');
    const name = filename();
    const file = new File([blob],name,{type:mime});
    const fallback = doc.createElement('button');
    fallback.type = 'button';
    // A fresh click gives Save As / Android Share its own user activation.
    if (!direct && (window.showSaveFilePicker || navigator.canShare?.({files:[file]}))) {
      fallback.textContent = 'Save another way';
      fallback.onclick = async () => {
        try {
          if (window.showSaveFilePicker) {
            const handle = await window.showSaveFilePicker({suggestedName:name});
            const stream = await handle.createWritable();
            await blob.stream().pipeTo(stream);
          } else await navigator.share({files:[file]});
        } catch(e) {
          if (e.name !== 'AbortError') update('Open this page in Chrome to save the file.');
        }
      };
    }
    try {
      const url = URL.createObjectURL(blob);
      const link = doc.createElement('a');
      link.href = url;
      link.download = name;
      doc.body.append(link);
      try { link.click(); } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
      label.textContent = 'Downloaded \u2714';
      update('Download requested. Check Chrome Downloads.');
    } catch {
      label.textContent = 'Retry';
      update('Your browser blocked the download. Open in Chrome or use another save option.');
    }
    if (fallback.onclick) status.append(' ',fallback);
  } catch(e) {
    label.textContent = 'Retry';
    update(e.message || 'Download interrupted. Try again in Chrome.');
  } finally {
    control.disabled = false;
    if (direct) {
      const fallback = doc.createElement('a');
      fallback.href = direct;
      fallback.download = filename();
      fallback.textContent = 'Download directly';
      status.append(' ',fallback);
    }
  }
}

async function fetchModel(update) {
  const response = await fetch('/sample-workbook.xlsx',{cache:'no-store'});
  if (!response.ok) throw Error(response.status === 429 ? 'Download limit reached. Try again in a minute.' : 'Could not fetch the workbook. Check your connection and retry.');
  const size = Number(response.headers.get('Content-Length'));
  if (size > limit) throw Error('File exceeds the 32 MB limit.');
  if (size < 3 * 1024 * 1024) return response.blob();
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > limit) { await reader.cancel(); throw Error('File exceeds the 32 MB limit.'); }
    chunks.push(value);
    update(Math.round(100 * bytes / size) + '% received');
  }
  return new Blob(chunks,{type:mime});
}
return {worksheet, project, fromWorkspace, encodeBook, deliver, fetchModel, checkSize};
})();
