import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const binary = process.env.LIVEKIT_BINARY;
if (!binary)
  throw Error("Set LIVEKIT_BINARY to the official LiveKit server executable.");
const key = randomBytes(24).toString("hex"),
  base = "http://127.0.0.1:4399";
const launch = (file, args, env) =>
  spawn(file, args, {
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
const lk = launch(
  binary,
  [
    "--bind",
    "127.0.0.1",
    "--node-ip",
    "127.0.0.1",
    "--port",
    "7980",
    "--udp-port",
    "7982",
  ],
  { LIVEKIT_KEYS: "roomtest: " + key },
);
const app = launch(process.execPath, ["preview.mjs"], {
  PORT: "4399",
  LIVEKIT_URL: "ws://127.0.0.1:7980",
  LIVEKIT_API_KEY: "roomtest",
  LIVEKIT_API_SECRET: key,
  SHEETLESS_DATA: await mkdtemp(join(tmpdir(), "sheetless-call-")),
});
let browser,
  logs = "";
for (const child of [lk, app])
  for (const pipe of [child.stdout, child.stderr])
    pipe.on("data", (s) => (logs = (logs + s).slice(-12000)));
async function ready(url) {
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw Error("Service did not start: " + url);
}
try {
  await Promise.all([ready(base), ready("http://127.0.0.1:7980")]);
  browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  const a = await browser.newPage(),
    b = await browser.newPage();
  const errors = [];
  for (const page of [a, b]) {
    page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") logs += "\n" + m.text();
    });
    page.on("dialog", (d) => d.accept());
  }
  const click = (p, label) =>
    p.getByRole("button", { name: label, exact: true }).click();
  await a.goto(base);
  await click(a, "Call room");
  await a.getByPlaceholder("Your name").fill("Owner A");
  await a.getByLabel("Use waiting room").check();
  const creation = a.waitForResponse(
    (r) =>
      r.url().endsWith("/call/action") &&
      r.request().postDataJSON().op === "create",
  );
  await click(a, "Start meeting");
  const room = (await (await creation).json()).room;
  await b.goto(base + "/#room=" + room);
  await b.getByPlaceholder("Your name").fill("Guest B");
  await click(b, "Join meeting");
  await b.getByText("Waiting for a host to admit you.").waitFor();
  await click(a, "People");
  await a.getByLabel("Actions for Guest B").selectOption("Admit");
  await b.getByRole("heading", { name: "Shop sales" }).waitFor();
  await a.getByLabel("Actions for Guest B").selectOption("Make host");
  await b.getByText("Guest B is now Host.").waitFor();
  await click(a, "Close panel");
  await click(a, "Camera off");
  await click(a, "Mic off");
  await b.locator(".roomTile video").first().waitFor();
  await b.waitForFunction(
    () => document.querySelector(".roomTile video")?.videoWidth > 0,
  );
  await b.evaluate(() => {
    window.testVideo = document.querySelector(".roomTile video");
  });
  for (const label of [
    "Call focus",
    "Work focus",
    "Mini",
    "Side by side",
    "Workspace",
  ])
    await click(b, label);
  await click(b, "Return to call");
  await click(b, "System PiP");
  const pipMode = await b.evaluate(() =>
    window.documentPictureInPicture?.window
      ? "document"
      : document.pictureInPictureElement
        ? "video"
        : "mini",
  );
  if (pipMode === "document") {
    assert.ok(
      await b.evaluate(
        () =>
          window.documentPictureInPicture.window.document.querySelector(
            ".roomTile video",
          ) === window.testVideo,
      ),
    );
    await b.evaluate(() => window.documentPictureInPicture.window.close());
  } else if (pipMode === "video")
    await b.evaluate(() => document.exitPictureInPicture());
  else await b.getByText(/System PiP is unavailable/).waitFor();
  await click(b, "Side by side");
  assert.ok(
    await b.evaluate(
      () =>
        window.testVideo === document.querySelector(".roomTile video") &&
        window.testVideo.srcObject.active,
    ),
  );
  await click(a, "Chat");
  await a.getByPlaceholder("Message", { exact: true }).fill("Look here");
  await a.getByPlaceholder("Cell or range (optional)").fill("A2:B3");
  await click(a, "Send");
  await click(b, "Chat");
  await click(b, "A2:B3");
  assert.equal(
    await b.getByLabel("Cell or range", { exact: true }).inputValue(),
    "A2:B3",
  );
  await click(b, "Close panel");
  await b
    .getByLabel("Selected cell value", { exact: true })
    .fill("Updated order");
  await b.getByLabel("Selected cell value", { exact: true }).press("Enter");
  await a
    .locator('td[data-ref="A2"] span', { hasText: "Updated order" })
    .waitFor();
  await click(a, "Share sheet");
  await b.waitForFunction(
    () => document.querySelector(".sharedScreen")?.videoWidth > 0,
  );
  await click(a, "Stop sharing");
  await b.locator(".sharedScreen").waitFor({ state: "detached" });
  await b.setViewportSize({ width: 390, height: 844 });
  await b.locator(".callGrip").focus();
  await b.keyboard.press("ArrowDown");
  assert.ok(
    await b.locator(".callPanel").evaluate((el) => el.clientHeight < 260),
  );
  await click(a, "Leave");
  await b.locator(".roomShell").waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log(
    "Passed two-browser LiveKit media, sheet sharing, admission, promotion, persistent layouts, " +
      pipMode +
      " PiP, chat range, shared edit, mobile sheet and end for everyone.",
  );
} catch (e) {
  console.error(
    logs
      .split("\n")
      .filter((line) => line.length < 400)
      .slice(-12)
      .join("\n")
      .replaceAll(key, "[redacted]"),
  );
  throw e;
} finally {
  await browser?.close();
  lk.kill();
  app.kill();
}
