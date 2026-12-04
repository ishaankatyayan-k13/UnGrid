export function installCommands(api, getBook, showFormulas) {
  const dialog = document.getElementById("commands"),
    query = document.getElementById("commandSearch"),
    results = document.getElementById("commandList");
  const book = () => getBook(),
    sheet = () => book().getActiveSheet(),
    range = () => sheet().getActiveRange() || sheet().getRange("A1");
  const row = () => range().getRow(),
    col = () => range().getColumn();
  const actions = new Map();
  function add(group, name, fn) {
    actions.set(name, { group, fn });
  }
  add("Editing", "Undo", () => api.undo());
  add("Editing", "Redo", () => api.redo());
  add("Editing", "Clear selected values", () => range().clearContent());
  add("Editing", "Go to cell or range", () => {
    const ref = prompt("Cell or range, for example A1:C5");
    if (!ref) return;
    if (
      !/^\$?[A-Z]{1,3}\$?[1-9]\d*(?::\$?[A-Z]{1,3}\$?[1-9]\d*)?$/i.test(
        ref.trim(),
      )
    )
      throw Error("Use a cell address or range.");
    sheet().getRange(ref.trim().toUpperCase()).activate();
  });
  add("Rows and columns", "Insert rows above", () =>
    sheet().insertRowsBefore(row(), range().getHeight()),
  );
  add("Rows and columns", "Insert columns to the left", () =>
    sheet().insertColumnsBefore(col(), range().getWidth()),
  );
  add("Rows and columns", "Delete selected rows", () =>
    sheet().deleteRows(row(), range().getHeight()),
  );
  add("Rows and columns", "Delete selected columns", () =>
    sheet().deleteColumns(col(), range().getWidth()),
  );
  add("Rows and columns", "Hide selected rows", () =>
    sheet().hideRows(row(), range().getHeight()),
  );
  add("Rows and columns", "Hide selected columns", () =>
    sheet().hideColumns(col(), range().getWidth()),
  );
  add("View", "Freeze top row", () => sheet().setFrozenRows(1));
  add("View", "Freeze first column", () => sheet().setFrozenColumns(1));
  add("View", "Unfreeze panes", () => {
    sheet().setFrozenRows(0);
    sheet().setFrozenColumns(0);
  });
  add("Worksheets", "Add worksheet", () => book().insertSheet());
  add("Worksheets", "Duplicate current worksheet", () =>
    book().duplicateActiveSheet(),
  );
  add("Worksheets", "Rename current worksheet", () => {
    const name = prompt("Worksheet name", sheet().getSheetName());
    if (name?.trim()) sheet().setName(name.trim());
  });
  add("Font", "Bold", () => range().setFontWeight("bold"));
  add("Font", "Italic", () => range().setFontStyle("italic"));
  add("Font", "Regular text", () =>
    range().setFontWeight("normal").setFontStyle("normal"),
  );
  for (const alignment of ["left", "center", "right"])
    add("Alignment", "Align " + alignment, () =>
      range().setHorizontalAlignment(alignment),
    );
  add("Alignment", "Wrap text", () => range().setWrap(true));
  add("Alignment", "Unwrap text", () => range().setWrap(false));
  add("Alignment", "Merge selected cells", () => range().merge());
  add("Alignment", "Unmerge cells", () => range().breakApart());
  for (const [label, pattern] of Object.entries({
    Number: "#,##0.00",
    Currency: "$#,##0.00",
    Percentage: "0.00%",
    Date: "yyyy-mm-dd",
    Time: "hh:mm",
    Integer: "#,##0",
    Scientific: "0.00E+00",
    Text: "@",
  }))
    add("Number formats", "Format as " + label.toLowerCase(), () =>
      range().setNumberFormat(pattern),
    );
  for (const [label, ascending] of [
    ["ascending", true],
    ["descending", false],
  ])
    add("Data", "Sort selection " + label, () =>
      range().sort({ column: 0, ascending }),
    );
  add("Data", "Filter selection", () => range().createFilter());
  add("Data", "Summarize totals by category", () => {
    const selected = range();
    if (
      selected.getWidth() !== 2 ||
      selected.getHeight() < 2 ||
      selected.getHeight() > 50001
    )
      throw Error(
        "Select two columns including headings, with categories on the left and amounts on the right.",
      );
    const [head, ...rows] = selected.getValues(),
      totals = new Map();
    for (const [label, value] of rows) {
      if (value == null || value === "") continue;
      if (typeof value !== "number")
        throw Error("The second column must contain numeric amounts.");
      const key = String(label ?? "");
      totals.set(key, (totals.get(key) || 0) + value);
    }
    const result = [
      [
        { v: String(head[0] || "Category"), t: 1 },
        { v: "Total " + String(head[1] || "amount"), t: 1 },
      ],
      ...Array.from(totals, ([key, v]) => [
        { v: key, t: 1 },
        { v, t: 2 },
      ]),
    ];
    const summary = book().insertSheet();
    summary.getRange(0, 0, result.length, 2).setValues(result);
    summary.getRange("A1:B1").setFontWeight("bold");
  });
  add("Formulas", "Insert function from formula table", showFormulas);
  add("Formulas", "Recalculate workbook", () =>
    api.getFormula().executeCalculation(),
  );
  for (const f of ["SUM", "AVERAGE", "COUNT", "MIN", "MAX"])
    add("Formulas", f + " below selection", () => {
      const r = range(),
        target = sheet().getRange(r.getRow() + r.getHeight(), r.getColumn());
      if (target.getValue() != null || target.getFormula())
        throw Error("The cell below the selection must be empty.");
      target.setFormula("=" + f + "(" + r.getA1Notation() + ")");
      target.activate();
    });
  function list() {
    results.replaceChildren();
    const rows = [...actions.entries()].filter(([name, item]) =>
      (item.group + " " + name)
        .toLowerCase()
        .includes(query.value.toLowerCase()),
    );
    if (!rows.length) {
      results.textContent = "No matching commands.";
      return;
    }
    for (const [name, { group, fn }] of rows) {
      const tr = document.createElement("tr"),
        td = document.createElement("td"),
        category = document.createElement("td"),
        btn = document.createElement("button");
      btn.textContent = name;
      category.textContent = group;
      btn.onclick = async () => {
        dialog.close();
        try {
          await fn();
        } catch (e) {
          document.getElementById("msg").textContent = e.message;
        }
      };
      td.append(btn);
      tr.append(td, category);
      results.append(tr);
    }
  }
  query.oninput = list;
  document.getElementById("commandsButton").onclick = () => {
    list();
    dialog.showModal();
    query.focus();
  };
}
