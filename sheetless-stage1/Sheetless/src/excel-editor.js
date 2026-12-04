import { createUniver, LocaleType, mergeLocales } from "@univerjs/presets";
import { IDescriptionService, FunctionType } from "@univerjs/engine-formula";
import { installCommands } from "./excel-commands.js";
import { installCharts } from "./excel-charts.js";
import { UniverSheetsCorePreset } from "@univerjs/preset-sheets-core";
import CoreLocale from "@univerjs/preset-sheets-core/locales/en-US";
import "@univerjs/preset-sheets-core/lib/index.css";
import { UniverSheetsSortPreset } from "@univerjs/preset-sheets-sort";
import SortLocale from "@univerjs/preset-sheets-sort/locales/en-US";
import "@univerjs/preset-sheets-sort/lib/index.css";
import { UniverSheetsFilterPreset } from "@univerjs/preset-sheets-filter";
import FilterLocale from "@univerjs/preset-sheets-filter/locales/en-US";
import "@univerjs/preset-sheets-filter/lib/index.css";
import { UniverSheetsFindReplacePreset } from "@univerjs/preset-sheets-find-replace";
import FindReplaceLocale from "@univerjs/preset-sheets-find-replace/locales/en-US";
import "@univerjs/preset-sheets-find-replace/lib/index.css";
import { UniverSheetsDataValidationPreset } from "@univerjs/preset-sheets-data-validation";
import DataValidationLocale from "@univerjs/preset-sheets-data-validation/locales/en-US";
import "@univerjs/preset-sheets-data-validation/lib/index.css";
import { UniverSheetsConditionalFormattingPreset } from "@univerjs/preset-sheets-conditional-formatting";
import ConditionalFormattingLocale from "@univerjs/preset-sheets-conditional-formatting/locales/en-US";
import "@univerjs/preset-sheets-conditional-formatting/lib/index.css";
import { UniverSheetsTablePreset } from "@univerjs/preset-sheets-table";
import TableLocale from "@univerjs/preset-sheets-table/locales/en-US";
import "@univerjs/preset-sheets-table/lib/index.css";

const $ = (id) => document.getElementById(id);
const bridge = parent.sheetlessExcel;
const XLSX = parent.XLSX;
const numeric = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
const node = (tag, value) =>
  Object.assign(document.createElement(tag), { textContent: value });
const report = (message) => {
  $("msg").textContent = message;
};
const run = (fn) => async (event) => {
  try {
    await fn(event);
  } catch (error) {
    report(error.message);
  }
};
const source = bridge.read();
const { univer, univerAPI: api } = createUniver({
  locale: LocaleType.EN_US,
  locales: {
    [LocaleType.EN_US]: mergeLocales(
      CoreLocale,
      SortLocale,
      FilterLocale,
      FindReplaceLocale,
      DataValidationLocale,
      ConditionalFormattingLocale,
      TableLocale,
    ),
  },
  presets: [
    UniverSheetsCorePreset({ container: "excel" }),
    UniverSheetsSortPreset(),
    UniverSheetsFilterPreset(),
    UniverSheetsFindReplacePreset(),
    UniverSheetsDataValidationPreset(),
    UniverSheetsConditionalFormattingPreset(),
    UniverSheetsTablePreset(),
  ],
});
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
function fromWorkspace() {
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
const initial = fromWorkspace();
let book = api.createWorkbook(initial.book);
const charts = installCharts(() => book, source.excel?.charts);
book.setActiveSheet(book.getSheetBySheetId(initial.active));
async function snapshot() {
  await book.endEditingAsync(true);
  const formula = api.getFormula();
  await formula.onCalculationResultApplied(10000);
  return book.save();
}
const service = univer.__getInjector().get(IDescriptionService);
let catalog = [];
function showReference() {
  const sheet = book.getActiveSheet(),
    cell = sheet.getActiveCell() || sheet.getRange("A1");
  $("target").textContent =
    "Formula for " + sheet.getSheetName() + "!" + cell.getA1Notation();
  $("formulaError").textContent = "";
  $("expression").value = cell.getFormula() || cell.getCellData()?.f || "";
  if (!catalog.length) {
    for (const [name, info] of service.getDescriptions()) {
      if (info.functionType >= FunctionType.DefinedName) continue;
      const params = info.functionParameter || [];
      catalog.push({
        name,
        category: FunctionType[info.functionType] || "Other",
        description: info.abstract || info.description,
        syntax:
          name +
          "(" +
          params
            .map((p) => (p.require ? p.name : "[" + p.name + "]"))
            .join(", ") +
          ")",
        example:
          "=" +
          name +
          "(" +
          params
            .filter((p) => p.require)
            .map((p) => p.example)
            .join(", ") +
          ")",
      });
    }
    catalog.sort((a, b) => a.name.localeCompare(b.name));
    [...new Set(catalog.map((f) => f.category))]
      .sort()
      .forEach((v) => $("category").add(new Option(v, v)));
  }
  filter();
  $("reference").showModal();
  $("search").focus();
}
function filter() {
  const search = $("search").value.trim().toUpperCase(),
    category = $("category").value;
  const results = catalog.filter(
    (f) =>
      (!category || f.category === category) &&
      (f.name + " " + f.description).toUpperCase().includes(search),
  );
  $("count").textContent =
    results.length + " of " + catalog.length + " functions";
  const fragment = document.createDocumentFragment();
  for (const f of results) {
    const row = document.createElement("tr"),
      first = document.createElement("td"),
      choose = node("button", f.name);
    choose.onclick = () => {
      $("expression").value = f.example;
      $("expression").focus();
    };
    first.append(choose);
    row.append(first, node("td", f.syntax), node("td", f.description));
    fragment.append(row);
  }
  $("functions").replaceChildren(fragment);
}
$("referenceButton").onclick = run(showReference);
$("category").onchange = filter;
$("search").oninput = filter;
$("insert").onclick = () => {
  try {
    const value = $("expression").value.trim();
    if (!value.startsWith("=") || value.length < 2)
      throw Error("Enter a formula starting with =.");
    const cell =
      book.getActiveSheet().getActiveCell() ||
      book.getActiveSheet().getRange("A1");
    cell.setFormula(value);
    $("reference").close();
  } catch (e) {
    $("formulaError").textContent = e.message;
  }
};
$("basics").onclick = () => $("help").showModal();
document
  .querySelectorAll("[data-close]")
  .forEach((b) => (b.onclick = () => b.closest("dialog").close()));
$("back").onclick = run(async () => {
  const data = await snapshot(),
    active = book.getActiveSheet().getSheetId();
  bridge.apply(project(data.sheets[active]), { book: data, active, charts });
});
$("discard").onclick = () => {
  if (confirm("Discard changes made since opening the workbook editor?"))
    bridge.close();
};
$("exportFile").onclick = run(async () => {
  const data = await snapshot(),
    out = XLSX.utils.book_new();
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
  XLSX.writeFile(
    out,
    (data.name || "Sheetless").replace(/\.xlsx$/i, "") + ".xlsx",
  );
});
$("importFile").onclick = () => $("file").click();
$("file").onchange = run(async () => {
  const file = $("file").files[0];
  $("file").value = "";
  if (!file) return;
  if (file.size > 4000000)
    throw Error("Choose an XLSX file smaller than 4 MB.");
  const buffer = await file.arrayBuffer();
  parent.checkExcelArchive(buffer);
  const x = XLSX.read(new parent.Uint8Array(buffer), {
      type: "array",
      cellNF: true,
    }),
    sheets = {},
    order = [];
  for (const name of x.SheetNames) {
    const ws = x.Sheets[name],
      s = worksheet(name, [[]], []);
    s.cellData = {};
    for (const [addr, v] of Object.entries(ws)) {
      if (addr.startsWith("!")) continue;
      const { r, c } = XLSX.utils.decode_cell(addr);
      s.rowCount = Math.max(s.rowCount, r + 1);
      s.columnCount = Math.max(s.columnCount, c + 1);
      const cell = {
        v: v.t === "e" ? v.w : v.t === "b" ? Number(v.v) : v.v,
        t: v.t === "n" ? 2 : v.t === "b" ? 3 : 1,
      };
      if (v.f) cell.f = "=" + v.f;
      if (v.z) cell.s = { n: { pattern: v.z } };
      (s.cellData[r] ??= {})[c] = cell;
    }
    s.mergeData = (ws["!merges"] || []).map((m) => ({
      startRow: m.s.r,
      startColumn: m.s.c,
      endRow: m.e.r,
      endColumn: m.e.c,
    }));
    sheets[s.id] = s;
    order.push(s.id);
  }
  if (!order.length) throw Error("The file has no worksheets.");
  if (
    !confirm("Open " + file.name + " in place of the current editor contents?")
  )
    return;
  const old = book;
  book = api.createWorkbook({
    id: crypto.randomUUID(),
    name: file.name,
    sheetOrder: order,
    sheets,
  });
  api.disposeUnit(old.getId());
  charts.length = 0;
  report("Opened " + file.name);
});
$("tools").inert = false;
installCommands(api, () => book, showReference);
if (
  location.hash === "#formulas" ||
  window.frameElement?.dataset.formulas === "true"
)
  requestAnimationFrame(showReference);
