import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

const binary = process.env.LIVEKIT_BINARY || "livekit-server";
const port = Number(process.env.SHEETLESS_MEDIA_PORT || 7880);
const url = "http://127.0.0.1:" + port;
const secret = randomBytes(32).toString("hex");
const provider = spawn(
  binary,
  [
    "--bind",
    "127.0.0.1",
    "--node-ip",
    "127.0.0.1",
    "--port",
    String(port),
    "--udp-port",
    String(port + 2),
    "--config-body",
    "rtc:\n  tcp_port: "+(port+1),
  ],
  {
    windowsHide: true,
    stdio: "inherit",
    env: { ...process.env, LIVEKIT_KEYS: "sheetless-local: " + secret },
  },
);
let preview,
  stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  preview?.kill();
  provider.kill();
  process.exitCode = code;
}
provider.on("error", (e) => {
  console.error(
    "Could not start LiveKit. Set LIVEKIT_BINARY to its executable.",
    e.message,
  );
  stop(1);
});
provider.on("exit", (code) => stop(code ?? 1));
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
let ready = false;
for (let attempt = 0; attempt < 50 && !stopping; attempt++) {
  try {
    ready = (await fetch(url, { signal: AbortSignal.timeout(500) })).ok;
  } catch {}
  if (ready) break;
  await delay(150);
}
if (ready && !stopping) {
  preview = spawn(process.execPath, ["preview.mjs", ...process.argv.slice(2)], {
    windowsHide: true,
    stdio: "inherit",
    env: {
      ...process.env,
      LIVEKIT_URL: url.replace("http", "ws"),
      LIVEKIT_API_KEY: "sheetless-local",
      LIVEKIT_API_SECRET: secret,
    },
  });
  const [code] = await once(preview, "exit");
  stop(code ?? 0);
} else if (!stopping) {
  console.error(
    "LiveKit did not start. Check whether the media ports are available.",
  );
  stop(1);
}
