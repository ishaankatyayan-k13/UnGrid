export function installCharts(getBook, saved) {
  const charts = saved || [];
  const dialog = document.querySelector("#chartDialog");
  const picker = dialog.querySelector("select");
  const canvas = dialog.querySelector("canvas");
  const status = dialog.querySelector("output");
  const type = dialog.querySelector("#chartType");

  function draw() {
    const spec = charts[picker.selectedIndex];
    canvas.hidden = !spec;
    if (!spec) {
      status.textContent =
        "Select a range with labels in the first column and numbers in the second.";
      return;
    }
    type.value = spec.type;
    const sheet = getBook().getSheetBySheetId(spec.sheet);
    const rows = sheet?.getRange(spec.address).getValues() || [];
    const points = rows.filter(
      (row) => typeof row[1] === "number" && Number.isFinite(row[1]),
    );
    const cs = getComputedStyle(document.documentElement);
    const tok = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = tok("--surface", "#ffffff");
    ctx.fillRect(0, 0, 760, 340);
    if (!points.length) {
      status.textContent = "The chart range has no numeric data.";
      return;
    }
    const values = points.map((p) => p[1]);
    const low = Math.min(0, ...values),
      high = Math.max(0, ...values);
    const y = (v) => 260 - ((v - low) / (high - low || 1)) * 225;
    const step = 635 / points.length,
      x = (i) => 95 + (i + 0.5) * step;
    ctx.font = "14px " + tok("--font-body", "system-ui");
    ctx.textAlign = "right";
    for (let i = 0; i <= 4; i++) {
      const v = low + ((high - low) * i) / 4,
        h = y(v);
      ctx.fillStyle = tok("--text-muted", "#34483e");
      ctx.fillText(
        v.toLocaleString(undefined, { maximumFractionDigits: 2 }),
        84,
        h + 4,
      );
      ctx.strokeStyle = tok("--chart-grid", "#d7e3db");
      ctx.beginPath();
      ctx.moveTo(90, h);
      ctx.lineTo(740, h);
      ctx.stroke();
    }
    const seriesColor = tok("--chart-1", tok("--primary", "#26715b"));
    ctx.fillStyle = seriesColor;
    ctx.strokeStyle = seriesColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    points.forEach(([label, v], i) => {
      if (spec.type === "Column")
        ctx.fillRect(
          x(i) - step * 0.32,
          Math.min(y(0), y(v)),
          step * 0.64,
          Math.max(1, Math.abs(y(v) - y(0))),
        );
      else if (i === 0) ctx.moveTo(x(i), y(v));
      else ctx.lineTo(x(i), y(v));
      if (i % Math.max(1, Math.ceil(points.length / 8)) === 0) {
        ctx.save();
        ctx.translate(x(i), 278);
        ctx.rotate(-0.25);
        ctx.textAlign = "center";
        ctx.fillText(String(label ?? ""), 0, 0, 85);
        ctx.restore();
      }
    });
    if (spec.type === "Line") {
      ctx.stroke();
      for (let i = 0; i < points.length; i++) {
        ctx.beginPath();
        ctx.arc(x(i), y(points[i][1]), 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    status.textContent =
      sheet.getSheetName() +
      "!" +
      spec.address +
      " · " +
      points.length +
      " values";
    canvas.setAttribute(
      "aria-label",
      spec.name + ". " + points.map(([k, v]) => k + " " + v).join(", "),
    );
  }
  function list(index) {
    picker.replaceChildren(...charts.map((c) => new Option(c.name)));
    picker.selectedIndex = index;
    draw();
  }
  document.querySelector("#charts").onclick = () => {
    list(Math.max(0, charts.length - 1));
    dialog.showModal();
  };
  picker.onchange = draw;
  type.onchange = () => {
    if (charts[picker.selectedIndex]) {
      charts[picker.selectedIndex].type = type.value;
      draw();
    }
  };
  dialog.querySelector("#newChart").onclick = () => {
    const sheet = getBook().getActiveSheet(),
      range = sheet.getActiveRange();
    if (
      !range ||
      range.getWidth() !== 2 ||
      range.getHeight() > 501 ||
      !range.getValues().some((r) => typeof r[1] === "number")
    ) {
      status.textContent =
        "Select two adjacent columns with up to 500 data rows. Put numbers in the second column.";
      return;
    }
    charts.push({
      sheet: sheet.getSheetId(),
      address: range.getA1Notation(),
      name: sheet.getSheetName() + " · " + range.getA1Notation(),
      type: type.value,
    });
    list(charts.length - 1);
  };
  dialog.querySelector("#dropChart").onclick = () => {
    if (picker.selectedIndex >= 0) charts.splice(picker.selectedIndex, 1);
    list(Math.max(0, charts.length - 1));
  };
  dialog.querySelector("#chartPng").onclick = () => {
    if (canvas.hidden) return;
    const link = document.createElement("a");
    link.download = "Sheetless chart.png";
    link.href = canvas.toDataURL();
    link.click();
  };
  return charts;
}
