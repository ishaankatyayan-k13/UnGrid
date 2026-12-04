import {
  randomUUID,
  randomBytes,
  createHash,
  timingSafeEqual,
  scryptSync,
} from "node:crypto";
import {
  AccessToken,
  RoomServiceClient,
  EgressClient,
  EncodedFileOutput,
  TrackSource,
} from "livekit-server-sdk";

const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status });
};
const text = (value, max = 1000) =>
  String(value ?? "")
    .replace(/[\u0000-\u0008\u000b-\u001f]/g, "")
    .trim()
    .slice(0, max);
const managers = ["Owner", "Host"];
const moderators = [...managers, "Co-host"];
const rights = ["View only", "Comment", "Annotate", "Edit"];
const roles = ["Host", "Co-host", "Participant", "Viewer"];
const sourceIds = [
  TrackSource.CAMERA,
  TrackSource.MICROPHONE,
  TrackSource.SCREEN_SHARE,
  TrackSource.SCREEN_SHARE_AUDIO,
];
const digest = (value) => createHash("sha256").update(value).digest("hex");
const publicMember = ({ secret, mediaIssued, ...info }) => info;
export function createCalls({ db, env = process.env, stage = 3 }) {
  const rooms = new Map(),
    limits = new Map();
  const configured =
    stage >= 2 &&
    !!(env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET);
  const args = [
    env.LIVEKIT_URL?.replace(/^ws/, "http"),
    env.LIVEKIT_API_KEY,
    env.LIVEKIT_API_SECRET,
  ];
  const service = configured && new RoomServiceClient(...args);
  const egress = configured && new EgressClient(...args);
  db.exec(
    "CREATE TABLE IF NOT EXISTS call_audit (room TEXT, time INTEGER, actor TEXT, action TEXT, target TEXT, detail TEXT)",
  );
  const auditStmt = db.prepare("INSERT INTO call_audit VALUES (?,?,?,?,?,?)");
  function audit(r, p, action, target = "", detail = "") {
    auditStmt.run(r.id, Date.now(), p.id, action, target, detail);
  }
  function snapshot(r, p) {
    if (p.status !== "active") return { self: p.id, status: p.status };
    return {
      self: p.id,
      status: "active",
      id: r.id,
      title: r.title,
      people: [...r.people.values()]
        .filter(
          (m) =>
            m.status === "active" ||
            (m.status === "waiting" && moderators.includes(p.role)),
        )
        .map(publicMember),
      cells: r.cells,
      marks: r.marks,
      chat: r.chat,
      notice: r.notice,
      locked: r.locked,
      lobby: r.lobby,
      spot: r.spot,
      theme: r.theme,
      font: r.font,
      recording: !!r.recording,
      media: configured,
      canRecord: configured && !!env.SHEETLESS_RECORDING_DIR,
      stage,
      screen: r.screen,
      ended: r.ended,
    };
  }
  function sendState(res, r, p, full = false) {
    const next = snapshot(r, p),
      delta = {},
      prior = res.callFields || {};
    for (const [key, value] of Object.entries(next)) {
      const encoded = JSON.stringify(value);
      if (full || prior[key] !== encoded) delta[key] = value;
      prior[key] = encoded;
    }
    res.callFields = prior;
    if (Object.keys(delta).length)
      res.write("data: " + JSON.stringify(full ? next : { delta }) + "\n\n");
  }
  function notify(r) {
    for (const [res, p] of r.streams) {
      sendState(res, r, p, res.callStatus !== p.status);
      res.callStatus = p.status;
      if (p.status === "removed" || p.status === "left" || r.ended) res.end();
    }
  }
  function add(r, name, role, status) {
    if (r.people.size >= 80) fail("This room is full.", 409);
    const token = randomBytes(32).toString("base64url");
    const p = {
      id: randomUUID(),
      name,
      role,
      status,
      access: role === "Owner" ? "Edit" : "View only",
      secret: digest(token),
      hand: false,
      consent: false,
    };
    r.people.set(p.id, p);
    audit(r, p, status === "waiting" ? "wait" : "join");
    r.notice = name + (status === "waiting" ? " requested entry." : " joined.");
    notify(r);
    return { room: r.id, peer: p.id, token, ...snapshot(r, p) };
  }
  function limited(key, max) {
    const now = Date.now();
    let bucket = limits.get(key);
    if (!bucket || bucket.until < now) {
      bucket = { until: now + 60000, count: 0 };
      limits.set(key, bucket);
    }
    if (++bucket.count > max)
      fail("Too many requests. Try again in a minute.", 429);
  }
  function access(p) {
    return managers.includes(p.role) ? 3 : rights.indexOf(p.access);
  }
  function can(p, list) {
    if (!list.includes(p.role)) fail("Your role cannot do that.", 403);
  }
  function grant(p, r) {
    return {
      canSubscribe: true,
      canPublish: p.role !== "Viewer",
      canPublishData: p.role !== "Viewer",
      canPublishSources: r.screen ? sourceIds : sourceIds.slice(0, 2),
    };
  }
  async function sync(r, p, remove = false) {
    if (!service || !p.mediaIssued) return;
    try {
      if (remove)
        await service.removeParticipant(r.id, p.id, {
          revokeTokenTs: BigInt(Math.floor(Date.now() / 1000) + 1),
        });
      else
        await service.updateParticipant(r.id, p.id, {
          metadata: JSON.stringify({ role: p.role }),
          permission: grant(p, r),
        });
    } catch (e) {
      if (e.status !== 404 && e.code !== "not_found") throw e;
    }
  }
  function cell(r, ref) {
    if (typeof ref !== "string" || !/^([A-Z]{1,2})([1-9]\d{0,3})$/.test(ref))
      fail("Choose a cell in the shared sheet.");
    const [, letters, n] = ref.match(/^([A-Z]+)(\d+)$/);
    const col =
      [...letters].reduce((v, c) => v * 26 + c.charCodeAt(0) - 64, 0) - 1;
    if (!r.cells[n - 1] || col >= r.cells[0].length)
      fail("Cell is outside the shared sheet.");
    return [Number(n) - 1, col];
  }
  async function action(r, p, b) {
    const op = b.op,
      t = r.people.get(b.target);
    if (op === "state") return snapshot(r, p);
    if (
      stage < 3 &&
      [
        "mark",
        "access",
        "package",
        "caption",
        "transcript",
        "record",
        "consent",
      ].includes(op)
    )
      fail("Available in Call Room stage 3.");
    function target() {
      if (!t || t.status !== "active") fail("Person has left.");
      return t;
    }
    if (op === "leave") {
      if (p.role === "Owner") fail("Transfer ownership or end the room first.");
      await sync(r, p, true);
      p.status = "left";
      p.hand = false;
      r.notice = p.name + " left.";
      audit(r, p, op);
      return;
    }
    if (p.status !== "active") fail("Wait for admission.", 403);
    if (op === "transcript") return { lines: r.lines || [] };
    if (op === "caption") {
      if (p.role === "Viewer") fail("Viewers can watch and chat.", 403);
      (r.lines ??= []).push({ name: p.name, value: text(b.value, 500) });
      if (r.lines.length > 1000) r.lines.shift();
      r.notice = p.name + " · " + text(b.value, 500);
      return;
    }
    if (op === "media") {
      if (!configured)
        fail(
          "Set LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET on the server to enable media.",
          503,
        );
      const tok = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
        identity: p.id,
        name: p.name,
        ttl: "2m",
        metadata: JSON.stringify({ role: p.role }),
      });
      const sources = r.screen ? sourceIds : sourceIds.slice(0, 2);
      tok.addGrant({
        room: r.id,
        roomJoin: true,
        canSubscribe: true,
        canPublish: p.role !== "Viewer",
        canPublishData: p.role !== "Viewer",
        canPublishSources: sources,
      });
      p.mediaIssued = true;
      return { url: env.LIVEKIT_URL, token: await tok.toJwt() };
    }
    if (op === "admit") {
      can(p, moderators);
      if (!t || t.status !== "waiting") fail("No pending request.");
      if (r.recording && !t.consent)
        fail("Stop recording before admitting another person.");
      t.status = "active";
      audit(r, t, "join");
    } else if (op === "role" || op === "transfer") {
      target();
      can(p, op === "transfer" ? ["Owner"] : managers);
      if (
        t === p ||
        t.role === "Owner" ||
        !roles.includes(op === "transfer" ? "Host" : b.value)
      )
        fail("Choose another eligible person.");
      if (
        p.role === "Host" &&
        (t.role !== "Participant" || !["Co-host", "Host"].includes(b.value))
      )
        fail("Only the owner can change this role.", 403);
      const next = op === "transfer" ? "Owner" : b.value;
      await sync(r, { ...t, role: next });
      if (op === "transfer") {
        try {
          await sync(r, { ...p, role: "Host" });
        } catch (e) {
          await sync(r, t);
          throw e;
        }
        p.role = "Host";
        audit(r, p, "role", p.id, "Owner → Host");
      }
      audit(r, p, "role", t.id, t.role + " → " + next);
      t.role = next;
      if (next === "Viewer") t.access = "View only";
      r.notice = t.name + " is now " + next + ".";
    } else if (op === "remove" || op === "mute") {
      can(p, op === "mute" ? moderators : managers);
      target();
      if (t === p || t.role === "Owner") fail("This person is protected.", 403);
      if (op === "remove") {
        await sync(r, t, true);
        t.status = "removed";
      } else if (t.mediaIssued && service) {
        const person = await service.getParticipant(r.id, t.id);
        for (const tr of person.tracks.filter(
          (x) => x.source === TrackSource.MICROPHONE,
        ))
          await service.mutePublishedTrack(r.id, t.id, tr.sid, true);
      }
    } else if (op === "access") {
      can(p, managers);
      target();
      if (
        t.role === "Viewer" ||
        managers.includes(t.role) ||
        !rights.includes(b.value)
      )
        fail("Choose an eligible role and access level.");
      t.access = b.value;
    } else if (op === "lock" || op === "lobby") {
      can(p, managers);
      r[op === "lock" ? "locked" : "lobby"] = !!b.value;
    } else if (op === "spot") {
      can(p, managers);
      if (b.target) target();
      r.spot = b.target || "";
    } else if (op === "screen") {
      can(p, managers);
      const next = { ...r, screen: !!b.value };
      const changed = [];
      try {
        for (const member of r.people.values())
          if (member.status === "active") {
            await sync(next, member);
            changed.push(member);
          }
      } catch (e) {
        await Promise.allSettled(changed.map((member) => sync(r, member)));
        throw e;
      }
      r.screen = next.screen;
    } else if (op === "end") {
      can(p, ["Owner"]);
      if (r.recording) {
        await egress.stopEgress(r.recording);
        r.recording = null;
      }
      if (service && [...r.people.values()].some((x) => x.mediaIssued)) {
        try {
          await service.deleteRoom(r.id);
        } catch (e) {
          if (e.status !== 404 && e.code !== "not_found") throw e;
        }
      }
      r.ended = true;
      for (const member of r.people.values())
        if (member.status === "active")
          audit(r, member, "leave", "", "Meeting ended");
    } else if (op === "consent") {
      if (r.recording) fail("Stop the recording first.");
      p.consent = !!b.value;
    } else if (op === "record") {
      can(p, managers);
      if (!egress || !env.SHEETLESS_RECORDING_DIR)
        fail(
          "Configure LiveKit Egress and a private recording directory.",
          503,
        );
      if (b.value && !r.recording) {
        if (
          [...r.people.values()].some(
            (x) => x.status === "active" && !x.consent,
          )
        )
          fail("Everyone must consent first.");
        const result = await egress.startRoomCompositeEgress(
          r.id,
          new EncodedFileOutput({
            filepath:
              env.SHEETLESS_RECORDING_DIR +
              "/" +
              r.id +
              "-" +
              randomUUID() +
              ".mp4",
          }),
        );
        r.recording = result.egressId;
      } else if (!b.value && r.recording) {
        await egress.stopEgress(r.recording);
        r.recording = null;
        for (const m of r.people.values()) m.consent = false;
      }
    } else if (op === "hand" || op === "reaction") {
      if (p.role === "Viewer") fail("Viewers can watch and chat.", 403);
      if (op === "hand") p.hand = !!b.value;
      r.notice =
        p.name +
        (op === "hand"
          ? p.hand
            ? " raised a hand."
            : " lowered their hand."
          : " " + text(b.value, 8));
    } else if (op === "chat") {
      const message = text(b.value),
        ref = text(b.ref, 14);
      if (ref) {
        const refs = ref.split(":");
        if (refs.length > 2) fail("Invalid range.");
        refs.forEach((x) => cell(r, x));
      }
      if (b.reply && !r.chat.some((m) => m.id === b.reply))
        fail("Original message is unavailable.");
      let attachment;
      if (b.file) {
        const types = [
          "image/png",
          "image/jpeg",
          "text/plain",
          "application/pdf",
        ];
        if (!types.includes(b.file.type))
          fail("Choose PNG, JPEG, text or PDF.");
        const data = Buffer.from(String(b.file.data), "base64");
        if (
          !data.length ||
          data.length > 256 * 1024 ||
          r.fileBytes + data.length > 8 * 1024 * 1024
        )
          fail("Attachment exceeds room limits.");
        const id = randomUUID();
        attachment = { id, name: text(b.file.name, 96), type: b.file.type };
        r.files.set(id, data);
        r.fileBytes += data.length;
      }
      if (!message && !attachment) fail("Enter a message.");
      r.chat.push({
        id: randomUUID(),
        name: p.name,
        text: message,
        ref,
        reply: b.reply,
        attachment,
      });
      if (r.chat.length > 120) r.chat.shift();
    } else if (op === "download") {
      const data = r.files.get(b.target);
      if (!data) fail("File unavailable.", 404);
      return { data: data.toString("base64") };
    } else if (op === "clear") {
      can(p, moderators);
      r.chat = [];
      r.files.clear();
      r.fileBytes = 0;
    } else if (op === "package") {
      can(p, managers);
      if (["light", "dark"].includes(b.value)) r.theme = b.value;
      else if (["sans", "serif"].includes(b.value)) r.font = b.value;
      else fail("Unknown package.");
    } else if (op === "cursor" || op === "edit" || op === "mark") {
      const [row, col] = cell(r, b.ref);
      if (op === "cursor") {
        p.cell = b.ref;
      }
      if (op === "edit") {
        if (access(p) < 3) fail("Edit permission required.", 403);
        if (typeof b.value !== "string" || b.value.length > 10000)
          fail("Enter up to 10,000 characters.");
        if (
          row === 0 &&
          (!b.value.trim() ||
            r.cells[0].some(
              (v, c) =>
                c !== col &&
                v.trim().toLowerCase() === b.value.trim().toLowerCase(),
            ))
        )
          fail("Use a unique, nonempty column name.");
        r.cells[row][col] = b.value;
      }
      if (op === "mark") {
        const kind = b.kind;
        if (
          !["note", "pen", "highlight", "laser"].includes(kind) ||
          access(p) < (kind === "note" ? 1 : 2)
        )
          fail("Annotation permission required.", 403);
        r.marks.push({
          ref: b.ref,
          kind,
          value: text(b.value, 200),
          name: p.name,
          time: Date.now(),
        });
        if (r.marks.length > 250) r.marks.shift();
      }
    } else fail("Unknown action.");
    if (
      !["cursor", "chat", "reaction", "hand", "role", "transfer"].includes(op)
    )
      audit(
        r,
        p,
        op,
        b.target || "",
        [
          "access",
          "package",
          "lock",
          "lobby",
          "screen",
          "record",
          "consent",
        ].includes(op)
          ? text(b.value, 80)
          : "",
      );
  }
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, v] of limits) if (v.until < now) limits.delete(key);
    for (const [id, r] of rooms) {
      if (r.ended) {
        rooms.delete(id);
        continue;
      }
      if (now - r.created > 4 * 3600000) {
        r.queue = r.queue
          .then(async () => {
            if (!r.ended) {
              const owner = [...r.people.values()].find(
                (m) => m.role === "Owner",
              );
              await action(r, owner, { op: "end" });
              notify(r);
            }
            rooms.delete(id);
          })
          .catch(() => {});
      }
    }
  }, 60000);
  cleanup.unref();
  return async function handle(req, res, user, origin = env.SHEETLESS_PUBLIC_ORIGIN || "http://" + req.headers.host) {
    const url = new URL(req.url, "http://localhost");
    const send = (value) => {
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(value ?? {}));
    };
    try {
      if (
        req.headers.origin &&
        req.headers.origin !== origin
      )
        fail("Origin rejected.", 403);
      if (req.method === "GET" && url.pathname === "/call/events") {
        const r = rooms.get(url.searchParams.get("room")),
          p = r?.people.get(url.searchParams.get("peer"));
        if (
          !p ||
          !["active", "waiting"].includes(p.status) ||
          r.ended ||
          p.secret !== digest(req.headers.authorization || "")
        )
          fail("Room session expired.", 403);
        if (r.streams.size >= 100) fail("Too many connections.", 429);
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-store",
          "X-Accel-Buffering": "no",
        });
        r.streams.set(res, p);
        if (p.offline) {
          p.offline = false;
          audit(r, p, "reconnect");
          notify(r);
        }
        sendState(res, r, p, true);
        res.callStatus = p.status;
        const timer = setInterval(() => res.write(": heartbeat\n\n"), 15000);
        res.on("close", () => {
          r.streams.delete(res);
          clearInterval(timer);
          if (
            r.ended ||
            [...r.streams.values()].includes(p) ||
            !["active", "waiting"].includes(p.status)
          )
            return;
          const disconnectedAt = Date.now();
          p.offline = disconnectedAt;
          notify(r);
          const grace = setTimeout(() => {
            r.queue = r.queue
              .then(async () => {
                if (
                  p.offline !== disconnectedAt ||
                  r.ended ||
                  !["active", "waiting"].includes(p.status)
                )
                  return;
                if (p.role === "Owner") {
                  audit(r, p, "disconnect");
                  return;
                }
                await action(r, p, { op: "leave" });
                notify(r);
              })
              .catch(() => {});
          }, 90000);
          grace.unref();
        });
        return;
      }
      if (
        req.method !== "POST" ||
        url.pathname !== "/call/action" ||
        !req.headers["content-type"]?.startsWith("application/json")
      )
        fail("Use a JSON request.", 405);
      req.setEncoding("utf8");
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 600000) fail("Request too large.", 413);
      }
      let b;
      try {
        b = JSON.parse(raw);
      } catch {
        fail("Invalid JSON.");
      }
      if (b.op === "create" || b.op === "join") {
        limited("entry:" + req.socket.remoteAddress, 80);
        limited("entry:" + user, 35);
        const name = text(b.name, 64);
        if (!name) fail("Enter your name.");
        const pass = text(b.pass, 96);
        if (b.op === "create") {
          const cells = b.cells;
          if (
            !Array.isArray(cells) ||
            !cells.length ||
            cells.length > 250 ||
            !Array.isArray(cells[0]) ||
            !cells[0].length ||
            cells[0].length > 52 ||
            cells.some(
              (row) => !Array.isArray(row) || row.length !== cells[0].length,
            )
          )
            fail("Choose a rectangular sheet up to 250 rows and 52 columns.");
          if (
            cells.some((row) =>
              row.some((v) => typeof v !== "string" || v.length > 10000),
            )
          )
            fail("Meeting cells support up to 10,000 characters each.");
          const id = randomBytes(18).toString("base64url"),
            r = {
              id,
              title: text(b.title, 100) || "Shared sheet",
              cells,
              created: Date.now(),
              people: new Map(),
              streams: new Map(),
              chat: [],
              marks: [],
              files: new Map(),
              fileBytes: 0,
              screen: true,
              theme: "light",
              font: "sans",
              locked: false,
              lobby: !!b.lobby,
              pass: pass ? scryptSync(pass, id, 32) : null,
              queue: Promise.resolve(),
            };
          rooms.set(id, r);
          return send(add(r, name, "Owner", "active"));
        }
        const r = rooms.get(b.room);
        if (!r || r.ended) fail("Meeting unavailable.", 404);
        await r.queue;
        if (r.ended || r.locked || r.recording)
          fail("Meeting is closed to new arrivals.", 403);
        if (r.pass && !timingSafeEqual(r.pass, scryptSync(pass, r.id, 32)))
          fail("Incorrect passcode.", 403);
        return send(
          add(r, name, "Participant", r.lobby ? "waiting" : "active"),
        );
      }
      const r = rooms.get(b.room),
        p = r?.people.get(b.peer);
      if (!p || p.secret !== digest(req.headers.authorization || ""))
        fail("Session unavailable.", 403);
      limited(p.id, 240);
      const task = r.queue.then(async () => {
        if (r.ended || !["active", "waiting"].includes(p.status))
          fail("Meeting ended or access revoked.", 403);
        const result = await action(r, p, b);
        if (!result) notify(r);
        return result || snapshot(r, p);
      });
      r.queue = task.catch(() => {});
      send(await task);
    } catch (e) {
      res.writeHead(e.status >= 400 && e.status <= 599 ? e.status : 500, {
        "Content-Type": "application/json",
      });
      res.end(
        JSON.stringify({
          error: e.status
            ? e.message
            : "Room service failed. Check the server configuration.",
        }),
      );
    }
  };
}
