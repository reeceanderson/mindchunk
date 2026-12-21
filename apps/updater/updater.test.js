// Tests for the updater's request handling and its Docker steps, with Docker stubbed.
// Run with `node --test` in this folder.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { createHandler, sameToken } = require("./server");
const { createUpdater, inWindow } = require("./updater");

const TOKEN = "a-long-enough-test-token-0123456789";
const quiet = () => {};

/** A fake Docker that answers the fixed commands and records every call. */
function fakeDocker({ hostDir, mount, runningId = "sha256:old", latestId = "sha256:new", pullError = null }) {
  const calls = [];
  const images = {
    "sha256:old": { Id: "sha256:old", Created: "2026-12-01T00:00:00Z", Config: { Labels: { "org.opencontainers.image.revision": "aaa111" } } },
    "sha256:new": { Id: "sha256:new", Config: { Labels: { "org.opencontainers.image.revision": "bbb222", "dev.mindchunk.commit-message": "Add a thing", "org.opencontainers.image.created": "2026-12-20T00:00:00Z" } } },
  };
  const run = async (file, args) => {
    calls.push([file, ...args]);
    assert.equal(file, "docker");
    const a = args.join(" ");
    if (a.startsWith("inspect self")) {
      return JSON.stringify({
        Config: {
          Labels: {
            "com.docker.compose.project": "mindchunk",
            "com.docker.compose.project.working_dir": hostDir,
            "com.docker.compose.project.config_files": path.join(hostDir, "docker-compose.yml"),
          },
        },
      });
    }
    if (a.startsWith("ps ")) return "c0ffee\n";
    if (a.startsWith("inspect c0ffee")) return JSON.stringify({ Image: runningId, Config: { Image: "ghcr.io/reeceanderson/mindchunk:latest" } });
    if (a.startsWith("pull")) {
      if (pullError) throw new Error(pullError);
      return "";
    }
    if (a.startsWith("image inspect sha256:old")) return JSON.stringify(images["sha256:old"]);
    if (a.startsWith("image inspect")) return JSON.stringify(images[latestId]);
    if (a.startsWith("compose") || a.startsWith("image prune")) return "";
    throw new Error(`unexpected command: ${a}`);
  };
  fs.mkdirSync(mount, { recursive: true });
  fs.writeFileSync(path.join(mount, "docker-compose.yml"), "services: {}\n");
  return { run, calls };
}

function setup(opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "updater-test-"));
  const mount = path.join(root, "project");
  const hostDir = path.join(root, "host", "opt", "mindchunk");
  const docker = fakeDocker({ hostDir, mount, ...opts });
  const updater = createUpdater({ run: docker.run, log: quiet, selfId: "self", projectMount: mount, dockerConfigDir: path.join(root, "cfg"), hostDockerConfig: path.join(root, "nope.json") });
  return { ...docker, updater, hostDir, mount };
}

async function serve(handler) {
  const server = http.createServer(handler);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, token) => {
    const res = await fetch(base + url, { method, headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: res.status, body: await res.json() };
  };
  return { call, close: () => new Promise((r) => server.close(r)) };
}

test("token comparison", () => {
  assert.equal(sameToken(TOKEN, TOKEN), true);
  assert.equal(sameToken(TOKEN + "x", TOKEN), false);
  assert.equal(sameToken("", TOKEN), false);
});

test("refuses every request when no token is configured", async () => {
  const s = await serve(createHandler({ token: "short", updater: setup().updater, log: quiet }));
  try {
    assert.equal((await s.call("GET", "/status", "short")).status, 503);
    assert.equal((await s.call("POST", "/update")).status, 503);
  } finally {
    await s.close();
  }
});

test("rejects missing and wrong tokens before routing", async () => {
  const { updater, calls } = setup();
  const s = await serve(createHandler({ token: TOKEN, updater, log: quiet }));
  try {
    assert.equal((await s.call("GET", "/check")).status, 401);
    assert.equal((await s.call("POST", "/update", "wrong")).status, 401);
    assert.equal((await s.call("GET", "/nowhere", "wrong")).status, 401);
    assert.equal(calls.length, 0, "no docker command runs without the token");
  } finally {
    await s.close();
  }
});

test("routes: unknown paths and methods are 404", async () => {
  const s = await serve(createHandler({ token: TOKEN, updater: setup().updater, log: quiet }));
  try {
    assert.equal((await s.call("GET", "/update", TOKEN)).status, 404);
    assert.equal((await s.call("POST", "/check", TOKEN)).status, 404);
    assert.equal((await s.call("GET", "/", TOKEN)).status, 404);
  } finally {
    await s.close();
  }
});

test("check reports a newer image with its commit", async () => {
  const { updater, hostDir, mount } = setup();
  const s = await serve(createHandler({ token: TOKEN, updater, log: quiet }));
  try {
    const { status, body } = await s.call("GET", "/check", TOKEN);
    assert.equal(status, 200);
    assert.equal(body.updateAvailable, true);
    assert.equal(body.current.commit, "aaa111");
    assert.equal(body.current.builtAt, "2026-12-01T00:00:00Z");
    assert.equal(body.latest.commit, "bbb222");
    assert.equal(body.latest.message, "Add a thing");
    assert.equal(fs.realpathSync(hostDir), fs.realpathSync(mount), "host path is linked to the mount");
  } finally {
    await s.close();
  }
});

test("check says up to date when the pulled image is the running one", async () => {
  const { updater } = setup({ latestId: "sha256:old" });
  assert.equal((await updater.check()).updateAvailable, false);
});

test("check passes registry errors through", async () => {
  const { updater } = setup({ pullError: "unauthorized" });
  const s = await serve(createHandler({ token: TOKEN, updater, log: quiet }));
  try {
    const { status, body } = await s.call("GET", "/check", TOKEN);
    assert.equal(status, 502);
    assert.match(body.error, /unauthorized/);
  } finally {
    await s.close();
  }
});

test("update replies first, then runs the fixed compose commands once", async () => {
  const { updater, calls, hostDir } = setup();
  const s = await serve(createHandler({ token: TOKEN, updater, log: quiet }));
  try {
    const first = await s.call("POST", "/update", TOKEN);
    assert.equal(first.status, 202);
    assert.deepEqual(first.body, { status: "updating" });
    assert.equal(calls.length, 0, "nothing ran before the reply");
    assert.equal((await s.call("POST", "/update", TOKEN)).status, 409, "a second update waits its turn");

    while (updater.status().updating) await new Promise((r) => setTimeout(r, 5));
    const base = ["docker", "compose", "-p", "mindchunk", "--project-directory", hostDir, "-f", path.join(hostDir, "docker-compose.yml")];
    const composeCalls = calls.filter((c) => c[1] === "compose");
    assert.deepEqual(composeCalls, [
      [...base, "pull", "web"],
      [...base, "up", "-d", "--no-deps", "web"],
    ]);
    const { body } = await s.call("GET", "/status", TOKEN);
    assert.equal(body.updating, false);
    assert.equal(body.lastUpdate.ok, true);
  } finally {
    await s.close();
  }
});

test("update window", () => {
  const at = (h) => new Date(2026, 0, 1, h, 30);
  assert.equal(inWindow("3-5", at(2)), false);
  assert.equal(inWindow("3-5", at(3)), true);
  assert.equal(inWindow("3-5", at(4)), true);
  assert.equal(inWindow("3-5", at(5)), false);
  assert.equal(inWindow("23-2", at(23)), true);
  assert.equal(inWindow("23-2", at(1)), true);
  assert.equal(inWindow("23-2", at(12)), false);
  assert.equal(inWindow("nonsense", at(3)), false);
});
