// Mindchunk updater: a small sidecar that can pull the web image and recreate the web
// container. It's the only service with the Docker socket, listens only on the compose
// network, and answers only requests that carry UPDATER_TOKEN.

"use strict";

const http = require("node:http");
const os = require("node:os");
const { execFile } = require("node:child_process");
const { createUpdater, inWindow } = require("./updater");
const { createHandler } = require("./server");

const PORT = Number(process.env.PORT) || 8080;
const env = process.env;

const log = (msg) => console.log(`${new Date().toISOString()} ${msg}`);

/** Runs a fixed command without a shell, so no argument is ever interpreted. */
function run(file, args) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: 10 * 60_000, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) return reject(new Error((stderr || err.message).trim().split("\n").slice(-3).join(" ")));
      resolve(stdout.trim());
    });
  });
}

// Compose sets each container's hostname to its short id, which `docker inspect` accepts.
const updater = createUpdater({ run, log, selfId: os.hostname() });
const server = http.createServer(createHandler({ token: env.UPDATER_TOKEN, updater, log }));
server.listen(PORT, () => log(`listening on :${PORT}`));

startAutoUpdate();

/** AUTO_UPDATE=true: every few minutes inside AUTO_UPDATE_HOURS, check and update if needed. */
function startAutoUpdate() {
  if (env.AUTO_UPDATE !== "true") return;
  const hours = env.AUTO_UPDATE_HOURS || "3-5";
  const minutes = Math.max(5, Number(env.AUTO_UPDATE_EVERY_MINUTES) || 30);
  log(`auto-update on: every ${minutes} min between ${hours} h (TZ=${env.TZ || "UTC"})`);
  setInterval(async () => {
    if (!inWindow(hours)) return;
    try {
      const result = await updater.check();
      if (result.updateAvailable && updater.startUpdate()) log("auto-update: updating");
    } catch (err) {
      log(`auto-update check failed: ${err.message}`);
    }
  }, minutes * 60_000);
}

// Nothing to flush on the way out; stop at once so `docker compose down` is quick.
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => process.exit(0));
