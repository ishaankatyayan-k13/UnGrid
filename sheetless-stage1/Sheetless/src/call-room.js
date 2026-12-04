const accountKey = key => document.documentElement.dataset.account ? key + ':' + document.documentElement.dataset.account : key;
import { roomLayout } from "./room-layout.js";
import { mediaSession, previewTracks } from "./room-media.js";
import { sharedSheet } from "./room-sheet.js";

const node = (tag, label, cls) => {
  const n = document.createElement(tag);
  if (label) n.textContent = label;
  if (cls) n.className = cls;
  return n;
};
const input = (label, type = "text") => {
  const i = node("input");
  i.type = type;
  i.ariaLabel = label;
  i.placeholder = label;
  return i;
};
const select = (label) => {
  const s = node("select");
  s.ariaLabel = label;
  return s;
};
const option = (s, value, label = value) => s.add(new Option(label, value));
const field = (label, control) => {
  const l = node("label");
  l.append(control, document.createTextNode(" " + label));
  return l;
};
const store = new EventTarget();
store.addEventListener("presenter-view", (e) => sheet?.view(e.detail));
let session,
  host,
  panel,
  media,
  layout,
  sheet,
  stream,
  devices = {},
  draftReply = "",
  panelTab = "",
  recognition,
  workspace = false,
  source;
let statusNode,
  refresh,
  persist,
  hot = {},
  mediaBusy = false;
const background = new Set();
function workspaceAccess(open) {
  for (const el of background) el.inert = false;
  background.clear();
  if (!open)
    for (const el of document.body.children)
      if (
        el !== host &&
        !el.inert &&
        !["SCRIPT", "LINK", "STYLE", "DIALOG"].includes(el.tagName)
      ) {
        el.inert = true;
        background.add(el);
      }
}
const notify = (msg) => {
  if (statusNode) statusNode.textContent = msg;
};
function error(e) {
  notify(
    e.name === "NotAllowedError"
      ? "Access was blocked. Allow the device or screen in browser settings and try again."
      : e.message,
  );
}
const button = (label, fn, cls) => {
  const b = node("button", label, cls);
  b.type = "button";
  b.onclick = async () => {
    try {
      await fn();
    } catch (e) {
      error(e);
    }
  };
  return b;
};
async function request(op, values = {}, s = session) {
  const res = await fetch("/call/action", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(s ? { Authorization: s.token } : {}),
    },
    body: JSON.stringify({ room: s?.room, peer: s?.peer, ...values, op }),
  });
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw Error("Start Sheetless with npm start and open its localhost URL.");
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
const act = async (op, data) => {
  try {
    return await request(op, data);
  } catch (e) {
    error(e);
  }
};
const entry = document.querySelector("#meeting");
const lobby = node("dialog", null, "callLobby");
lobby.ariaLabel = "Join a Sheetless call";
document.body.append(lobby);
let pre = [],
  previewVersion = 0;
function stopPreview() {
  previewVersion++;
  pre.forEach((t) => t.stop());
  pre = [];
}
lobby.addEventListener("close", stopPreview);
function openLobby() {
  if (session) {
    workspace = false;
    host.classList.remove("workspaceMini");
    workspaceAccess(false);
    layout?.set("split");
    host.querySelector(".callGrip").focus();
    return;
  }
  if (lobby.open) return;
  lobby.replaceChildren();
  const h = node("header");
  h.append(
    node("h2", "Call room"),
    button("Close", () => lobby.close()),
  );
  lobby.append(h);
  const preview = node("div", "Camera preview", "preVideo"),
    name = input("Your name"),
    code = input("Room code or invite link"),
    pass = input("Optional passcode", "password");
  name.value = sessionStorage.getItem(accountKey("call-name")) || "";
  code.value = new URLSearchParams(location.hash.slice(1)).get("room") || "";
  const video = select("Camera"),
    audio = select("Microphone"),
    muted = input("Join muted", "checkbox"),
    cameraOn = input("Join with camera on", "checkbox"),
    blur = input("Blur background", "checkbox"),
    waiting = input("Use waiting room", "checkbox");
  muted.checked = true;
  function choices() {
    return {
      video: video.value,
      audio: audio.value,
      blur: blur.checked,
      muted: muted.checked,
    };
  }
  async function enumerate() {
    const list = (await navigator.mediaDevices?.enumerateDevices()) || [];
    for (const [el, kind] of [
      [video, "videoinput"],
      [audio, "audioinput"],
    ]) {
      const old = el.value;
      el.replaceChildren();
      option(el, "", "System default");
      list
        .filter((d) => d.kind === kind && d.deviceId)
        .forEach((d, i) =>
          option(el, d.deviceId, d.label || kind + " " + (i + 1)),
        );
      el.value = old;
    }
  }
  async function showPreview() {
    stopPreview();
    const version = previewVersion;
    const local = await previewTracks(video.value, audio.value, blur.checked);
    if (version !== previewVersion || !lobby.open) {
      local.forEach((t) => t.stop());
      return;
    }
    pre = local;
    preview.replaceChildren();
    const t = pre.find((t) => t.kind === "video");
    if (t) {
      const v = t.attach();
      v.muted = true;
      preview.append(v);
    }
    const a = pre.find((t) => t.kind === "audio");
    if (a) {
      const meter = node("meter");
      meter.ariaLabel = "Microphone level";
      preview.append(meter);
      const ctx = new AudioContext(),
        an = ctx.createAnalyser();
      ctx
        .createMediaStreamSource(new MediaStream([a.mediaStreamTrack]))
        .connect(an);
      const samples = new Uint8Array(an.fftSize);
      const tick = () => {
        if (!pre.includes(a)) {
          ctx.close();
          return;
        }
        an.getByteTimeDomainData(samples);
        meter.value = Math.max(...samples.map((v) => Math.abs(v - 128))) / 128;
        requestAnimationFrame(tick);
      };
      tick();
    }
    await enumerate();
  }
  for (const el of [video, audio, blur])
    el.onchange = () => {
      if (pre.length) showPreview().catch(error);
    };
  const start = button("Start meeting", () => join(true), "accent"),
    enter = button("Join meeting", () => join(false));
  async function join(create) {
    start.disabled = enter.disabled = true;
    try {
      let room = code.value.trim();
      if (room.includes("#"))
        room = new URLSearchParams(room.split("#").pop()).get("room");
      devices = choices();
      devices.camera = cameraOn.checked;
      const book = create ? window.sheetlessRoomSource() : null;
      const data = await request(
        create ? "create" : "join",
        {
          name: name.value,
          room,
          pass: pass.value,
          lobby: waiting.checked,
          ...(book ? { cells: book.cells, title: book.title } : {}),
        },
        null,
      );
      session = { room: data.room, peer: data.peer, token: data.token };
      sessionStorage.setItem(accountKey("sheetless-active-call"), JSON.stringify(session));
      source = book;
      sessionStorage.setItem(accountKey("call-name"), name.value);
      lobby.close();
      mount();
      apply(data);
      listen(session);
    } finally {
      start.disabled = enter.disabled = false;
    }
  }
  const grid = node("div", null, "preFields");
  for (const [label, el] of [
    ["Display name", name],
    ["Camera", video],
    ["Microphone", audio],
    ["Invitation", code],
    ["Passcode", pass],
  ]) {
    const l = node("label", label);
    l.append(el);
    grid.append(l);
  }
  const opts = node("div", null, "preOpts");
  opts.append(
    field("Join muted", muted),
    field("Join with camera on", cameraOn),
    field("Background blur", blur),
    field("Waiting room for new meeting", waiting),
  );
  statusNode = node("p");
  statusNode.setAttribute("role", "status");
  lobby.append(
    preview,
    button("Preview camera and microphone", showPreview),
    grid,
    opts,
    start,
    enter,
    statusNode,
  );
  lobby.showModal();
  enumerate().catch(error);
}
async function listen(s) {
  stream = new AbortController();
  const signal = stream.signal;
  while (session === s && !signal.aborted) {
    try {
      const res = await fetch(
        "/call/events?" + new URLSearchParams({ room: s.room, peer: s.peer }),
        { headers: { Authorization: s.token }, signal },
      );
      if (res.status === 403) {
        await finish("Room access ended.");
        return;
      }
      if (!res.ok) throw Error();
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let idx;
        while ((idx = buf.indexOf("\n\n")) >= 0) {
          const packet = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          if (packet.startsWith("data: ") && s === session)
            apply(JSON.parse(packet.slice(6)));
        }
      }
    } catch {
      if (signal.aborted) return;
    }
    if (session === s) {
      notify("Reconnecting to room updates…");
      await new Promise((r) => setTimeout(r, 900));
    }
  }
}
function apply(data) {
  if (data.delta) data = { ...store.snapshot, ...data.delta };
  if (data.ended || ["removed", "left"].includes(data.status)) {
    finish(data.ended ? "Meeting ended." : "You left the room.");
    return;
  }
  if (data.status === "waiting") {
    host.dataset.wait = "yes";
    notify("Waiting for a host to admit you.");
    return;
  }
  const prev = store.snapshot;
  store.snapshot = data;
  host.dataset.wait = "no";
  sheet.update(data);
  media.update();
  refresh();
  if (data.notice !== prev?.notice) notify(data.notice);
  if (!prev && data.media) connect(true).catch(error);
}
async function connect(first = false) {
  if (mediaBusy || media.room.state === "connected") return;
  mediaBusy = true;
  const current = session,
    connection = media;
  let tracks = [];
  try {
    const token = await request("media");
    const me = store.snapshot.people.find((p) => p.id === store.snapshot.self);
    if (first && me.role !== "Viewer" && (devices.camera || !devices.muted))
      tracks = await previewTracks(
        devices.camera ? devices.video : false,
        devices.muted ? false : devices.audio,
        devices.blur,
      );
    if (current !== session) {
      tracks.forEach((t) => t.stop());
      return;
    }
    await connection.connect(token, tracks);
  } catch (e) {
    tracks.forEach((t) => t.stop());
    throw e;
  } finally {
    mediaBusy = false;
  }
}
async function finish(message) {
  if (!session) return;
  const last = store.snapshot;
  session = null;
  sessionStorage.removeItem(accountKey("sheetless-active-call"));
  stream?.abort();
  recognition?.stop();
  recognition = null;
  layout.close();
  await media.close();
  if (source && last) source.save(last.cells);
  source = null;
  store.snapshot = null;
  host.remove();
  workspaceAccess(true);
  entry.querySelector("span").textContent = "Call room";
  entry.focus();
  store.onmedia = null;
  store.removeEventListener("media", persist);
  hot = {};
  draftReply = "";
  panelTab = "";
  workspace = false;
  document.querySelector("#status").textContent = message;
  if (location.hash.startsWith("#room="))
    history.replaceState(null, "", location.pathname + location.search);
}
function mount() {
  entry.querySelector("span").textContent = "Return to call";
  host = node("section", null, "roomShell");
  host.ariaLabel = "Sheetless meeting";
  const work = node("section", null, "sharedWork"),
    divider = node("div", null, "roomDivider");
  divider.tabIndex = 0;
  divider.setAttribute("role", "separator");
  divider.ariaLabel = "Resize work zone";
  divider.setAttribute("aria-orientation", "vertical");
  divider.setAttribute("aria-valuemin", "26");
  divider.setAttribute("aria-valuemax", "72");
  panel = node("section", null, "callPanel");
  panel.ariaLabel = "Call zone";
  const grip = node("button", "Call room", "callGrip");
  grip.title = "Drag to move. Double-click to expand.";
  const header = node("header");
  header.append(grip);
  const layouts = node("nav", null, "layoutNav");
  for (const [key, label] of [
    ["split", "Side by side"],
    ["call", "Call focus"],
    ["work", "Work focus"],
    ["mini", "Mini"],
  ]) {
    const b = button(label, () => layout.set(key));
    b.dataset.layoutChoice = key;
    layouts.append(b);
  }
  layouts.append(
    button("System PiP", () => layout.system()),
    button("Workspace", () => {
      workspace = !workspace;
      host.classList.toggle("workspaceMini", workspace);
      workspaceAccess(workspace);
      layout.set(workspace ? "mini" : "split");
      entry.focus();
    }),
  );
  const tiles = node("div", null, "roomTiles"),
    bar = node("div", null, "callBar"),
    extras = node("div", null, "callExtras"),
    drawer = node("section", null, "roomDrawer");
  drawer.hidden = true;
  const recorder = node("span", null, "recordFlag"),
    quality = node("small");
  header.append(quality, recorder);
  statusNode = node("p", null, "roomNotice");
  statusNode.setAttribute("role", "status");
  statusNode.setAttribute("aria-live", "polite");
  panel.append(header, tiles, drawer, bar, extras, statusNode);
  host.append(layouts, work, divider, panel);
  document.body.append(host);
  sheet = sharedSheet(work, act, notify, (v) => media.sendView(v));
  layout = roomLayout(host, panel, grip, divider, notify);
  media = mediaSession(tiles, store, notify);
  workspaceAccess(false);
  grip.focus();
  tiles.ondblclick = () => {
    if (workspace) openLobby();
    else if (host.dataset.layout === "mini") layout.toggle();
  };
  const me = () =>
    store.snapshot?.people.find((p) => p.id === store.snapshot.self);
  const mediaBtn = (name, kind) =>
    button(name, async () => {
      if (!store.snapshot?.media)
        throw Error(
          "Media requires LiveKit. Set the three LIVEKIT server variables and restart Sheetless.",
        );
      if (media.room.state !== "connected") await connect();
      await media.toggle(kind, devices);
    });
  const mic = mediaBtn("Mic off", "mic"),
    cam = mediaBtn("Camera off", "cam"),
    share = mediaBtn("Share screen", "share");
  const leave = button(
    "Leave",
    async () => {
      if (me()?.role === "Owner") {
        if (
          !confirm(
            "End this meeting for everyone? Transfer ownership first if others should stay.",
          )
        )
          return;
        await request("end");
      } else await request("leave");
      await finish("You left the room.");
    },
    "leave",
  );
  bar.append(mic, cam, leave);
  const people = node("div"),
    chat = node("div"),
    settings = node("div"),
    panes = { People: people, Chat: chat, Settings: settings };
  function showTab(tab) {
    panelTab = panelTab === tab ? "" : tab;
    if (panelTab && host.dataset.layout === "mini") layout.set("split");
    drawer.hidden = !panelTab;
    for (const [k, v] of Object.entries(panes)) v.hidden = k !== panelTab;
  }
  drawer.append(
    button("Close panel", () => showTab(panelTab)),
    ...Object.values(panes),
  );
  const hand = button("Raise hand", () => act("hand", { value: !me()?.hand })),
    react = button("👏", () => act("reaction", { value: "👏" }));
  react.ariaLabel = "Send applause";
  extras.append(
    share,
    button("Share sheet", async () => {
      if (!store.snapshot.media)
        throw Error("Configure LiveKit to share worksheet video.");
      if (media.room.state !== "connected") await connect();
      await media.sheet(sheet.capture);
    }),
    hand,
    react,
    button("Grid / speaker", () => media.view()),
  );
  for (const key of Object.keys(panes))
    extras.append(button(key, () => showTab(key)));
  hot = {
    m: () => mic.click(),
    v: () => cam.click(),
    h: () => hand.click(),
    c: () => {
      if (workspace) openLobby();
      showTab("Chat");
    },
    p: () => (workspace ? openLobby() : layout.toggle()),
    l: () => (workspace ? openLobby() : layout.cycle()),
    Escape: () => openLobby(),
  };
  const invite = button("Copy invite", async () => {
    const url = new URL(location.href);
    url.hash = "room=" + session.room;
    await navigator.clipboard.writeText(url.href);
    notify("Invite copied. Share the passcode separately.");
  });
  const list = node("div");
  people.append(invite, list);
  const log = node("div", null, "roomChat");
  log.setAttribute("role", "log");
  const msg = input("Message"),
    link = input("Cell or range (optional)"),
    file = input("Attach a file", "file");
  file.accept = ".txt,.pdf,.png,.jpg,.jpeg";
  const reply = node("button");
  reply.hidden = true;
  reply.onclick = () => {
    draftReply = "";
    reply.hidden = true;
  };
  async function send() {
    let attachment;
    const f = file.files[0];
    if (f) {
      if (f.size > 256 * 1024)
        throw Error("Choose a file smaller than 256 KB.");
      const raw = new Uint8Array(await f.arrayBuffer());
      let str = "";
      for (const b of raw) str += String.fromCharCode(b);
      attachment = { name: f.name, type: f.type, data: btoa(str) };
    }
    await request("chat", {
      value: msg.value,
      ref: link.value.toUpperCase(),
      reply: draftReply,
      file: attachment,
    });
    msg.value = link.value = file.value = draftReply = "";
    reply.hidden = true;
  }
  msg.onkeydown = (e) => {
    if (e.key === "Enter") send().catch(error);
  };
  chat.append(
    log,
    reply,
    msg,
    link,
    button("Link selection", () => (link.value = sheet.ref)),
    file,
    button("Send", send, "accent"),
  );
  let lastChat = "",
    lastPeople = "",
    lastSettings = "";
  function drawChat(s) {
    const stamp = JSON.stringify(s.chat);
    if (stamp === lastChat) return;
    lastChat = stamp;
    log.replaceChildren();
    for (const m of s.chat) {
      const row = node("article");
      row.append(node("strong", m.name));
      if (m.reply) {
        const orig = s.chat.find((x) => x.id === m.reply);
        row.append(
          node(
            "blockquote",
            orig ? orig.name + " · " + orig.text : "Earlier message",
          ),
        );
      }
      row.append(node("p", m.text));
      if (m.ref) row.append(button(m.ref, () => sheet.jump(m.ref)));
      if (m.attachment)
        row.append(
          button("Download " + m.attachment.name, async () => {
            const { data } = await request("download", {
              target: m.attachment.id,
            });
            const url = URL.createObjectURL(
              new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], {
                type: "application/octet-stream",
              }),
            );
            const a = node("a");
            a.href = url;
            a.download = m.attachment.name;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 3000);
          }),
        );
      row.append(
        button("Reply", () => {
          draftReply = m.id;
          reply.hidden = false;
          reply.textContent = "Replying to " + m.name + " ×";
          msg.focus();
        }),
      );
      log.append(row);
    }
    log.scrollTop = log.scrollHeight;
  }
  function drawPeople(s) {
    const stamp = JSON.stringify(
      s.people.map((p) => [
        p.id,
        p.role,
        p.status,
        p.hand,
        p.access,
        p.consent,
      ]),
    );
    if (stamp === lastPeople) return;
    lastPeople = stamp;
    list.replaceChildren();
    const owner = me().role === "Owner",
      manager = owner || me().role === "Host",
      mod = manager || me().role === "Co-host";
    for (const p of s.people) {
      const row = node("article");
      row.append(
        node("strong", p.name + (p.id === s.self ? " · You" : "")),
        node(
          "small",
          p.status === "waiting"
            ? "Waiting"
            : p.role + (p.hand ? " · Hand raised" : ""),
        ),
      );
      const actions = select("Actions for " + p.name);
      option(actions, "", "Choose action");
      const jobs = {};
      const add = (label, fn) => {
        option(actions, label);
        jobs[label] = fn;
      };
      const run = (op, extra = {}) => act(op, { target: p.id, ...extra });
      if (p.status === "waiting") add("Admit", () => run("admit"));
      else {
        add("Pin / unpin", () => media.pin(p.id));
        if (manager)
          add("Spotlight / clear", () =>
            act("spot", { target: s.spot === p.id ? "" : p.id }),
          );
        if (p.id !== s.self && p.role !== "Owner") {
          if (mod) add("Mute microphone", () => run("mute"));
          if (manager)
            add(
              "Remove",
              () => confirm("Remove " + p.name + "?") && run("remove"),
            );
          if (owner || (manager && p.role === "Participant"))
            for (const role of owner
              ? ["Host", "Co-host", "Participant", "Viewer"]
              : ["Host", "Co-host"])
              if (role !== p.role)
                add(
                  "Make " + role.toLowerCase(),
                  () =>
                    confirm("Make " + p.name + " " + role + "?") &&
                    run("role", { value: role }),
                );
          if (owner)
            add(
              "Transfer ownership",
              () =>
                confirm("Transfer ownership to " + p.name + "?") &&
                run("transfer"),
            );
          if (
            s.stage === 3 &&
            manager &&
            !["Owner", "Host", "Viewer"].includes(p.role)
          )
            for (const value of ["View only", "Comment", "Annotate", "Edit"])
              add("Sheet · " + value, () => run("access", { value }));
        }
      }
      actions.onchange = () => {
        jobs[actions.value]?.();
        actions.value = "";
      };
      row.append(actions);
      list.append(row);
    }
  }
  function drawSettings(s) {
    const stamp = JSON.stringify([
      me().role,
      me().consent,
      s.locked,
      s.lobby,
      s.screen,
      s.recording,
      s.theme,
      s.font,
    ]);
    if (stamp === lastSettings) return;
    lastSettings = stamp;
    settings.replaceChildren();
    settings.append(
      button("Connect media", () => connect()),
      button("Enable audio playback", () => media.room.startAudio()),
      button("System picture in picture", () => layout.system()),
    );
    const manager = ["Owner", "Host"].includes(me().role);
    if (manager) {
      for (const [op, value, name] of [
        ["lock", s.locked, "Room lock"],
        ["lobby", s.lobby, "Waiting room"],
        ["screen", s.screen, "Allow screen sharing"],
      ])
        settings.append(
          button(name + " · " + (value ? "On" : "Off"), () =>
            act(op, { value: !value }),
          ),
        );
      if (s.stage === 3) {
        const packages = select("Install theme or font");
        for (const val of ["light", "dark", "sans", "serif"])
          option(packages, val);
        settings.append(
          packages,
          button("Install package", () =>
            act("package", { value: packages.value }),
          ),
        );
      }
    }
    if (manager || me().role === "Co-host")
      settings.append(
        button(
          "Clear room chat",
          () =>
            confirm("Clear all room messages and attachments?") && act("clear"),
        ),
      );
    if (s.stage < 3) return;
    settings.append(
      node(
        "p",
        "Recording captures the room’s audio and video. Everyone must consent before it starts.",
      ),
      button(
        me().consent ? "Withdraw recording consent" : "Consent to recording",
        () => act("consent", { value: !me().consent }),
      ),
    );
    if (manager)
      settings.append(
        button(s.recording ? "Stop recording" : "Start recording", () =>
          act("record", { value: !s.recording }),
        ),
      );
    settings.append(
      button("Share my captions / stop", () => captions()),
      button("Read transcript", async () => {
        const data = await request("transcript");
        const pre = node(
          "pre",
          data.lines.map((l) => l.name + " · " + l.value).join("\n") ||
            "No captions yet.",
        );
        settings.append(pre);
      }),
    );
  }
  function captions() {
    if (recognition) {
      recognition.stop();
      return;
    }
    if (!store.media?.mic)
      throw Error("Turn on your microphone before sharing captions.");
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech)
      throw Error("Speech recognition is unavailable in this browser.");
    if (
      !confirm(
        "Use browser speech recognition and share your words with this room? Members can read the transcript during the meeting.",
      )
    )
      return;
    const rec = new Speech();
    recognition = rec;
    rec.continuous = true;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++)
        if (e.results[i].isFinal)
          act("caption", { value: e.results[i][0].transcript });
    };
    rec.onend = () => (recognition = null);
    rec.onerror = (e) => notify("Captions stopped · " + e.error);
    rec.start();
  }
  refresh = () => {
    const s = store.snapshot;
    drawPeople(s);
    drawSettings(s);
    drawChat(s);
    recorder.textContent = s.recording ? "● Recording" : "";
    hand.textContent = me().hand ? "Lower hand" : "Raise hand";
    share.disabled = !s.screen || me().role === "Viewer";
    mic.disabled = cam.disabled = me().role === "Viewer";
    host.dataset.palette = panel.dataset.palette = s.theme;
  };
  persist = () => {
    const m = store.media;
    if (!m.mic && recognition) recognition.stop();
    mic.textContent = m.mic ? "Mute mic" : "Mic off";
    cam.textContent = m.cam ? "Stop camera" : "Camera off";
    share.textContent = m.share ? "Stop sharing" : "Share screen";
    quality.textContent = store.snapshot?.media
      ? m.quality || "Connecting"
      : "Media offline";
  };
  store.addEventListener("media", persist);
}
entry.onclick = openLobby;
document.addEventListener(
  "keydown",
  (e) => {
    if (
      !session ||
      !store.snapshot ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.repeat ||
      e.target.closest("input,textarea,select,[contenteditable=true]")
    )
      return;
    const key = e.key === "Escape" ? e.key : e.key.toLowerCase();
    if (hot[key]) {
      e.preventDefault();
      e.stopImmediatePropagation();
      hot[key]();
    }
  },
  true,
);
async function restore() {
  const saved = sessionStorage.getItem(accountKey("sheetless-active-call"));
  if (
    saved &&
    performance.getEntriesByType("navigation")[0]?.type === "reload"
  ) {
    try {
      const previous = JSON.parse(saved),
        invite = new URLSearchParams(location.hash.slice(1)).get("room");
      if (!invite || invite === previous.room) {
        const data = await request("state", {}, previous);
        session = previous;
        devices = { muted: true, camera: false };
        mount();
        apply(data);
        listen(previous);
        return;
      }
    } catch {
      sessionStorage.removeItem(accountKey("sheetless-active-call"));
    }
  }
  if (location.hash.startsWith("#room=")) openLobby();
}
restore();
