import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { createCalls } from "../src/call-server.mjs";
test("admission, signed grants, roles, sheet rights, chat links, private transcript, ownership and audit", async (t) => {
  const db = new DatabaseSync(":memory:");
  const handle = createCalls({
    db,
    env: {
      LIVEKIT_URL: "ws://127.0.0.1:7880",
      LIVEKIT_API_KEY: "test",
      LIVEKIT_API_SECRET: "a".repeat(40),
    },
  });
  const server = http.createServer((req, res) => handle(req, res, "browser"));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => {
    server.closeAllConnections();
    server.close();
    db.close();
  });
  const base = "http://127.0.0.1:" + server.address().port;
  async function call(op, b = {}, s) {
    const res = await fetch(base + "/call/action", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(s ? { Authorization: s.token } : {}),
      },
      body: JSON.stringify({ op, room: s?.room, peer: s?.peer, ...b }),
    });
    return { code: res.status, ...(await res.json()) };
  }
  const owner = await call("create", {
    name: "Founder",
    cells: [["Sales"], ["100"]],
    lobby: true,
    pass: "quartz",
  });
  assert.equal(owner.code, 200);
  const join = (name, pass = "quartz") =>
    call("join", { name, room: owner.room, pass });
  assert.equal((await join("Guest", "wrong")).code, 403);
  const guest = await join("Guest");
  assert.equal(guest.status, "waiting");
  assert.equal(guest.cells, undefined);
  assert.equal((await call("media", {}, guest)).code, 403);
  await call("admit", { target: guest.peer }, owner);
  assert.equal(
    (await call("edit", { ref: "A2", value: "200" }, guest)).code,
    403,
  );
  assert.equal(
    (await call("role", { target: owner.peer, value: "Viewer" }, guest)).code,
    403,
  );
  await call("access", { target: guest.peer, value: "Edit" }, owner);
  assert.equal(
    (await call("edit", { ref: "A2", value: "200" }, guest)).cells[1][0],
    "200",
  );
  const promoted = await call(
    "role",
    { target: guest.peer, value: "Host" },
    owner,
  );
  assert.equal(promoted.people.find((p) => p.id === guest.peer).role, "Host");
  const token = await call("media", {}, guest);
  assert.equal(token.code, 200);
  const claims = JSON.parse(
    Buffer.from(token.token.split(".")[1], "base64url"),
  );
  assert.equal(JSON.parse(claims.metadata).role, "Host");
  assert.equal(claims.video.roomAdmin, undefined);
  assert.ok(claims.exp - claims.nbf <= 120);
  const third = await join("Test");
  await call("admit", { target: third.peer }, guest);
  await call("role", { target: third.peer, value: "Co-host" }, guest);
  assert.equal((await call("end", {}, third)).code, 403);
  assert.equal((await call("remove", { target: owner.peer }, guest)).code, 403);
  assert.equal(
    (await call("role", { target: third.peer, value: "Viewer" }, owner)).code,
    200,
  );
  const viewer = await call("media", {}, third);
  assert.equal(
    JSON.parse(Buffer.from(viewer.token.split(".")[1], "base64url")).video
      .canPublish,
    false,
  );
  assert.equal((await call("hand", { value: true }, third)).code, 403);
  const chat = await call("chat", { ref: "A1:A2", value: "Sales?" }, third);
  assert.equal(chat.chat.at(-1).ref, "A1:A2");
  assert.equal((await call("caption", { value: "hello" }, owner)).code, 200);
  assert.equal((await call("transcript", {}, guest)).lines[0].value, "hello");
  assert.equal(
    (await call("transcript", {}, { ...guest, token: "other" })).code,
    403,
  );
  await call("lock", { value: true }, guest);
  assert.equal((await join("Late")).code, 403);
  // Ownership transfer and termination also work before anyone requests a media credential.
  const second = await call("create", { name: "A", cells: [["x"]] });
  const next = await call("join", { room: second.room, name: "B" });
  await call("transfer", { target: next.peer }, second);
  assert.equal((await call("end", {}, second)).code, 403);
  assert.equal((await call("end", {}, next)).ended, true);
  assert.ok(
    db.prepare("SELECT COUNT(*) AS n FROM call_audit WHERE action='role'").get()
      .n >= 4,
  );
});
