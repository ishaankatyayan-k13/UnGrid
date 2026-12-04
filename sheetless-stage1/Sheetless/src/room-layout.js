export function roomLayout(host, panel, grip, divider, status) {
  let mode = "split",
    previous = "split",
    pip,
    sheetHeight = 46;
  const modes = ["split", "call", "work", "mini"];
  const limit = (v, min, max) => Math.max(min, Math.min(max, v));
  const setWidth = (n) => {
    const width = limit(n, 26, 72);
    host.style.setProperty("--work", width + "%");
    localStorage.setItem("call-divider", width);
    divider.setAttribute("aria-valuenow", Math.round(width));
  };
  setWidth(Number(localStorage.getItem("call-divider")) || 59);
  function set(next) {
    if (!modes.includes(next)) return;
    if (pip) {
      host.append(panel);
      pip.close();
      pip = null;
    }
    if (next === "mini" && mode !== "mini") previous = mode;
    mode = next;
    host.dataset.layout = next;
    panel.style.removeProperty("left");
    panel.style.removeProperty("top");
    panel.style.removeProperty("width");
    panel.style.removeProperty("height");
    for (const btn of host.querySelectorAll("[data-layout-choice]"))
      btn.setAttribute(
        "aria-pressed",
        String(btn.dataset.layoutChoice === next),
      );
  }
  function drag(el, move, end) {
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const start = {
        x: e.clientX,
        y: e.clientY,
        rect: panel.getBoundingClientRect(),
        height: sheetHeight,
      };
      el.setPointerCapture(e.pointerId);
      const moving = (ev) => move(ev, start);
      const up = (ev) => {
        el.removeEventListener("pointermove", moving);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
        end?.(ev, start);
      };
      el.addEventListener("pointermove", moving);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    });
  }
  drag(divider, (e) =>
    setWidth(((e.clientX - host.offsetLeft) * 100) / host.clientWidth),
  );
  divider.onkeydown = (e) => {
    if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      setWidth(
        Number(localStorage.getItem("call-divider")) +
          (e.key === "ArrowLeft" ? -2 : 2),
      );
    }
  };
  function mobile() {
    return matchMedia("(max-width: 720px)").matches;
  }
  function sheet(n) {
    sheetHeight = n;
    host.style.setProperty("--sheet-height", n + "dvh");
  }
  function snap() {
    const box = panel.getBoundingClientRect();
    panel.style.left =
      (box.left + box.width / 2 < innerWidth / 2
        ? 8
        : Math.max(8, innerWidth - box.width - 8)) + "px";
    panel.style.top =
      (box.top + box.height / 2 < innerHeight / 2
        ? 8
        : Math.max(8, innerHeight - box.height - 8)) + "px";
  }
  drag(
    grip,
    (e, s) => {
      if (pip) return;
      if (mobile()) {
        sheet(
          limit(s.height + ((s.y - e.clientY) * 100) / innerHeight, 16, 85),
        );
        return;
      }
      if (["work", "mini"].includes(mode)) {
        panel.style.left =
          limit(s.rect.left + e.clientX - s.x, 0, innerWidth - s.rect.width) +
          "px";
        panel.style.top =
          limit(s.rect.top + e.clientY - s.y, 0, innerHeight - s.rect.height) +
          "px";
      }
    },
    () => {
      if (pip) return;
      if (mobile())
        sheet(
          [18, 46, 82].reduce((a, b) =>
            Math.abs(b - sheetHeight) < Math.abs(a - sheetHeight) ? b : a,
          ),
        );
      else if (["work", "mini"].includes(mode)) snap();
    },
  );
  grip.ondblclick = () => set(mode === "mini" ? previous : "split");
  grip.onkeydown = (e) => {
    if (mobile() && ["ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      sheet(limit(sheetHeight + (e.key === "ArrowUp" ? 32 : -32), 18, 82));
    } else if (
      !mobile() &&
      ["work", "mini"].includes(mode) &&
      e.key.startsWith("Arrow")
    ) {
      e.preventDefault();
      const b = panel.getBoundingClientRect();
      if (e.key === "ArrowLeft" || e.key === "ArrowRight")
        panel.style.left =
          (e.key === "ArrowLeft" ? 8 : Math.max(8, innerWidth - b.width - 8)) +
          "px";
      else
        panel.style.top =
          (e.key === "ArrowUp" ? 8 : Math.max(8, innerHeight - b.height - 8)) +
          "px";
    } else if (e.key === "Enter") {
      if (mobile()) sheet(sheetHeight < 45 ? 46 : sheetHeight < 80 ? 82 : 18);
      else set(mode === "mini" ? previous : "mini");
    }
  };
  const resize = document.createElement("button");
  resize.textContent = "↘";
  resize.className = "roomResize";
  resize.title = resize.ariaLabel = "Resize floating call";
  panel.append(resize);
  drag(resize, (e, s) => {
    panel.style.width =
      limit(s.rect.width + e.clientX - s.x, 220, innerWidth - s.rect.left) +
      "px";
    panel.style.height =
      limit(s.rect.height + e.clientY - s.y, 180, innerHeight - s.rect.top) +
      "px";
  });
  resize.onkeydown = (e) => {
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    const b = panel.getBoundingClientRect();
    panel.style.width =
      limit(
        b.width + ({ ArrowLeft: -16, ArrowRight: 16 }[e.key] || 0),
        220,
        innerWidth - 16,
      ) + "px";
    panel.style.height =
      limit(
        b.height + ({ ArrowUp: -16, ArrowDown: 16 }[e.key] || 0),
        180,
        innerHeight - 16,
      ) + "px";
    snap();
  };
  async function system() {
    if (window.documentPictureInPicture) {
      try {
        const w = await window.documentPictureInPicture.requestWindow({
          width: 380,
          height: 300,
        });
        set("mini");
        pip = w;
        w.document.title = "Sheetless Call";
        const css = document.createElement("link");
        css.rel = "stylesheet";
        css.href = new URL("/room.css", location.href);
        w.document.head.append(css);
        w.document.body.className = "systemRoom";
        w.document.body.append(panel);
        w.addEventListener("pagehide", () => {
          if (panel.ownerDocument === w.document) host.append(panel);
          pip = null;
        });
        return;
      } catch {}
    }
    const video =
      panel.querySelector(".featured video") || panel.querySelector("video");
    if (document.pictureInPictureEnabled && video?.readyState >= 2) {
      try {
        await video.requestPictureInPicture();
        return;
      } catch {}
    }
    set("mini");
    status("System PiP is unavailable for this view. In-page mini mode is on.");
  }
  set("split");
  return {
    set,
    system,
    toggle: () => set(mode === "mini" ? previous : "mini"),
    cycle: () => set(modes[(modes.indexOf(mode) + 1) % 4]),
    close: () => set("split"),
  };
}
