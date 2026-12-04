export function sharedSheet(root, act, notice, sendView) {
  const node = (tag, value) =>
    Object.assign(document.createElement(tag), { textContent: value || "" });
  const head = node("header"),
    title = node("h2"),
    work = node("span", "Shared workbook");
  head.append(work, title);
  const tools = node("div");
  tools.className = "sheetTools";
  const address = node("input");
  address.value = "A1";
  address.ariaLabel = "Cell or range";
  const formula = node("input");
  formula.ariaLabel = "Selected cell value";
  const mode = node("select");
  mode.ariaLabel = "Annotation tool";
  for (const s of [
    "Select",
    "Text note",
    "Pen",
    "Highlighter",
    "Laser pointer",
  ])
    mode.add(new Option(s, s));
  const follow = node("button", "Follow presenter");
  follow.setAttribute("aria-pressed", "false");
  const scroll = node("div"),
    table = node("table"),
    notes = node("p");
  scroll.className = "sharedScroll";
  scroll.append(table);
  tools.append(address, formula, mode, follow);
  root.append(head, tools, scroll, notes);
  const canvas = node("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  let snap,
    selection = "A1",
    rangeEnd = "",
    following = false,
    lastView = "",
    cells = new Map(),
    previous = [],
    painted = new Set(),
    stroke;
  let lastScroll = 0;
  scroll.onscroll = () => {
    if (
      snap?.people.find((p) => p.id === snap.self)?.role === "Owner" &&
      Date.now() - lastScroll > 70
    ) {
      lastScroll = Date.now();
      sendView({ top: scroll.scrollTop, left: scroll.scrollLeft });
    }
  };
  function jump(ref, move = true) {
    const [start, end = ""] = ref.toUpperCase().split(":");
    if (!cells.has(start) || (end && !cells.has(end))) {
      notice("Choose a cell inside the shared sheet.");
      return;
    }
    cells.get(selection)?.classList.remove("selected");
    for (const n of table.querySelectorAll(".inRange"))
      n.classList.remove("inRange");
    selection = start;
    rangeEnd = end;
    const td = cells.get(start);
    td.classList.add("selected");
    address.value = start + (end ? ":" + end : "");
    formula.value = td.firstChild.textContent;
    if (end) {
      const last = cells.get(end);
      for (const n of cells.values())
        if (
          n.cellIndex >= Math.min(td.cellIndex, last.cellIndex) &&
          n.cellIndex <= Math.max(td.cellIndex, last.cellIndex) &&
          n.parentNode.rowIndex >=
            Math.min(td.parentNode.rowIndex, last.parentNode.rowIndex) &&
          n.parentNode.rowIndex <=
            Math.max(td.parentNode.rowIndex, last.parentNode.rowIndex)
        )
          n.classList.add("inRange");
    }
    if (move) td.scrollIntoView({ block: "nearest", inline: "nearest" });
    notes.textContent = (snap?.marks || [])
      .filter((m) => m.ref === start && m.kind === "note")
      .map((m) => m.name + " · " + m.value)
      .join("  ");
  }
  address.onkeydown = (e) => {
    if (e.key === "Enter") {
      jump(address.value);
      act("cursor", { ref: selection });
    }
  };
  follow.onclick = () => {
    following = !following;
    lastView = "";
    follow.setAttribute("aria-pressed", following);
    update(snap);
  };
  formula.onkeydown = (e) => {
    if (e.key === "Enter")
      act("edit", { ref: selection, value: formula.value });
  };
  table.onclick = (e) => {
    const td = e.target.closest("[data-ref]");
    if (!td) return;
    jump(td.dataset.ref, false);
    act("cursor", { ref: selection });
    const kind = {
      "Text note": "note",
      Highlighter: "highlight",
      "Laser pointer": "laser",
    }[mode.value];
    if (kind) {
      const value = kind === "note" ? prompt("Note for " + selection) : "";
      if (value !== null) act("mark", { ref: selection, kind, value });
    }
  };
  table.ondblclick = () => {
    if (!formula.readOnly) {
      formula.focus();
      formula.select();
    }
  };
  table.tabIndex = 0;
  table.setAttribute(
    "aria-label",
    "Shared worksheet. Use arrow keys to select a cell, Enter to edit, or Space to apply the selected tool.",
  );
  table.onkeydown = (e) => {
    const pos = XLSX.utils.decode_cell(selection);
    if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      pos.r = Math.max(
        0,
        Math.min(
          snap.cells.length - 1,
          pos.r + ({ ArrowUp: -1, ArrowDown: 1 }[e.key] || 0),
        ),
      );
      pos.c = Math.max(
        0,
        Math.min(
          snap.cells[0].length - 1,
          pos.c + ({ ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0),
        ),
      );
      jump(XLSX.utils.encode_cell(pos));
      act("cursor", { ref: selection });
    } else if (e.key === "Enter") {
      e.preventDefault();
      table.ondblclick();
    } else if (e.key === " ") {
      e.preventDefault();
      if (mode.value === "Pen")
        act("mark", { ref: selection, kind: "pen", value: "10,75 90,75" });
      else cells.get(selection).click();
    }
  };
  function point(e, td) {
    const b = td.getBoundingClientRect();
    return [
      Math.round(100 * Math.max(0, Math.min(1, (e.clientX - b.x) / b.width))),
      Math.round(100 * Math.max(0, Math.min(1, (e.clientY - b.y) / b.height))),
    ].join(",");
  }
  table.onpointerdown = (e) => {
    const td = e.target.closest("[data-ref]");
    if (td && mode.value === "Pen") {
      td.setPointerCapture(e.pointerId);
      stroke = { td, points: [point(e, td)] };
    }
  };
  table.onpointermove = (e) => {
    if (stroke && stroke.points.length < 24)
      stroke.points.push(point(e, stroke.td));
  };
  table.onpointerup = () => {
    if (stroke) {
      act("mark", {
        ref: stroke.td.dataset.ref,
        kind: "pen",
        value: stroke.points.join(" "),
      });
      stroke = null;
    }
  };
  function capture() {
    const cs = getComputedStyle(root);
    const tok = (n, f) => cs.getPropertyValue(n).trim() || f;
    const ctx = canvas.getContext("2d"),
      first = cells.get(selection)?.parentNode.rowIndex || 1,
      start = Math.max(0, first - 8);
    ctx.fillStyle = tok("--bg", "#f4f6f4");
    ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = tok("--primary", "#17583f");
    ctx.font = "bold 28px " + tok("--font-body", "system-ui");
    ctx.fillText(snap.title, 24, 44);
    const rows = snap.cells.slice(start, start + 17),
      col = Math.max(0, (cells.get(selection)?.cellIndex || 1) - 4),
      w = 1250 / Math.min(8, snap.cells[0].length);
    rows.forEach((row, i) =>
      row.slice(col, col + 8).forEach((v, j) => {
        const x = 15 + j * w,
          y = 62 + i * 37;
        ctx.strokeStyle = tok("--border", "#c9d6cd");
        ctx.strokeRect(x, y, w, 37);
        ctx.fillStyle = tok("--text", "#152622");
        ctx.font = "17px " + tok("--font-body", "system-ui");
        ctx.fillText(v, x + 5, y + 24, w - 10);
      }),
    );
    return canvas;
  }
  function update(s) {
    snap = s;
    mode.hidden = s.stage < 3;
    title.textContent = s.title;
    root.dataset.palette = s.theme;
    root.dataset.font = s.font;
    const self = s.people.find((x) => x.id === s.self);
    formula.readOnly = !(
      ["Owner", "Host"].includes(self.role) || self.access === "Edit"
    );
    if (!cells.size) {
      const tr = table.insertRow();
      tr.append(node("th"));
      for (let c = 0; c < s.cells[0].length; c++)
        tr.append(node("th", XLSX.utils.encode_col(c)));
      s.cells.forEach((row, r) => {
        const tr = table.insertRow();
        tr.append(node("th", String(r + 1)));
        row.forEach((_, c) => {
          const td = tr.insertCell();
          td.dataset.ref = XLSX.utils.encode_cell({ r, c });
          td.append(node("span"));
          cells.set(td.dataset.ref, td);
        });
      });
    }
    s.cells.forEach((row, r) =>
      row.forEach((v, c) => {
        if (v !== previous[r]?.[c])
          cells.get(XLSX.utils.encode_cell({ r, c })).firstChild.textContent =
            v;
      }),
    );
    previous = s.cells;
    for (const td of painted) {
      td.classList.remove("highlight", "laser");
      td.querySelectorAll("small,svg").forEach((n) => n.remove());
    }
    painted.clear();
    for (const m of s.marks) {
      const td = cells.get(m.ref);
      if (!td) continue;
      painted.add(td);
      if (m.kind === "highlight") td.classList.add("highlight");
      if (m.kind === "laser" && Date.now() - m.time < 3500) {
        td.classList.add("laser");
        setTimeout(() => td.classList.remove("laser"), 3500);
      }
      if (m.kind === "pen" && /^(\d{1,3},\d{1,3} ?)+$/.test(m.value)) {
        const ns = "http://www.w3.org/2000/svg",
          svg = document.createElementNS(ns, "svg"),
          line = document.createElementNS(ns, "polyline");
        svg.setAttribute("viewBox", "0 0 100 100");
        svg.setAttribute("preserveAspectRatio", "none");
        line.setAttribute("points", m.value);
        svg.append(line);
        td.append(svg);
      }
    }
    for (const p of s.people) {
      const td = cells.get(p.cell);
      if (td && p.id !== s.self) {
        const badge = node("small", p.name);
        badge.style.background =
          "hsl(" + (parseInt(p.id.slice(0, 4), 16) % 360) + " 45% 35%)";
        td.append(badge);
        painted.add(td);
      }
    }
    const presenter = s.people.find((p) => p.role === "Owner");
    if (following && presenter?.cell && presenter.cell !== lastView) {
      lastView = presenter.cell;
      jump(lastView);
    } else if (
      document.activeElement !== formula &&
      document.activeElement !== address
    )
      jump(selection + (rangeEnd ? ":" + rangeEnd : ""), false);
  }
  return {
    update,
    jump,
    view(v) {
      if (following && Number.isFinite(v?.top) && Number.isFinite(v?.left))
        scroll.scrollTo(v.left, v.top);
    },
    capture,
    get ref() {
      return selection + (rangeEnd ? ":" + rangeEnd : "");
    },
  };
}
