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
const {worksheet, project, fromWorkspace, deliver, encodeBook} = parent.ExcelDownload;
const initial = fromWorkspace(source, report);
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
// Keep the original OOXML package for an untouched import, including parts
// the editor cannot reconstruct (for example chart drawings and validation).
let importedOriginal;
const signature = data => JSON.stringify([data.sheetOrder, data.sheets, data.styles, data.resources, charts]);
$("exportFile").onclick = () => deliver($("exportFile"), async () => {
  const data = await snapshot();
  if (importedOriginal?.signature === signature(data)) return importedOriginal.file;
  return encodeBook(data);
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
  importedOriginal = { file, signature: signature(await snapshot()) };
  report("Opened " + file.name);
});
$("tools").inert = false;
installCommands(api, () => book, showReference);
if (
  location.hash === "#formulas" ||
  window.frameElement?.dataset.formulas === "true"
)
  requestAnimationFrame(showReference);
