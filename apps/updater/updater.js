// The work the updater does: find the running web container, pull its image, compare,
// and recreate the container. Every command is fixed; nothing from a request reaches
// the argument lists. `run(file, args)` is injected so tests can stub Docker out.

"use strict";

const fs = require("node:fs");
const path = require("node:path");

const SERVICE = "web";
// Image references come from `docker inspect`, never from a request, but check anyway.
const IMAGE_REF = /^[a-z0-9][a-z0-9._\-/:@]*$/i;

const LABELS = {
  project: "com.docker.compose.project",
  workingDir: "com.docker.compose.project.working_dir",
  configFiles: "com.docker.compose.project.config_files",
  service: "com.docker.compose.service",
  commit: "org.opencontainers.image.revision",
  created: "org.opencontainers.image.created",
  source: "org.opencontainers.image.source",
  message: "dev.mindchunk.commit-message",
};

function createUpdater({
  run,
  log = console.log,
  selfId,
  // Where docker-compose.yml's folder is mounted (read-only) inside this container.
  projectMount = "/project",
  hostDockerConfig = "/host-docker/config.json",
  dockerConfigDir = process.env.DOCKER_CONFIG,
  startDelayMs = 500,
}) {
  let compose = null; // { project, workingDir, files } once we know them
  let checking = null; // the check in flight, shared by everyone who asks meanwhile
  let lastCheck = null;
  let updating = false;
  let lastUpdate = null; // { startedAt, finishedAt, ok, error }

  const inspect = async (args) => JSON.parse(await run("docker", [...args, "--format", "{{json .}}"]));

  /**
   * Compose labels every container with its project name, folder and files. Reading them
   * off this container means the owner doesn't have to repeat them in .env. The folder is
   * mounted elsewhere (/project), but compose must see the host's own path, or `./data` would turn
   * into a path that doesn't exist on the host. A symlink at the host path fixes that.
   */
  async function composeProject() {
    if (compose) return compose;
    const me = await inspect(["inspect", selfId]);
    const labels = me.Config?.Labels ?? {};
    const project = labels[LABELS.project];
    const workingDir = labels[LABELS.workingDir];
    if (!project || !workingDir) throw new Error("This container wasn't started by docker compose");
    linkHostPath(workingDir, projectMount);
    const files = (labels[LABELS.configFiles] || path.join(workingDir, "docker-compose.yml")).split(",").filter(Boolean);
    for (const f of files) {
      if (!fs.existsSync(f)) throw new Error(`Compose file ${f} isn't inside the mounted folder`);
    }
    compose = { project, workingDir, files };
    log(`compose project "${project}" in ${workingDir}`);
    return compose;
  }

  function linkHostPath(workingDir, projectMount) {
    if (!path.isAbsolute(workingDir)) throw new Error(`Unexpected compose folder ${workingDir}`);
    try {
      if (fs.realpathSync(workingDir) === fs.realpathSync(projectMount)) return;
    } catch {
      // Not there yet: make the link below.
    }
    if (fs.existsSync(workingDir) || isSymlink(workingDir)) throw new Error(`${workingDir} already exists inside the updater`);
    fs.mkdirSync(path.dirname(workingDir), { recursive: true });
    fs.symlinkSync(projectMount, workingDir);
  }

  /**
   * The registry login lives on the host. Copy it in before talking to the registry so a
   * fresh `docker login` on the host works without restarting this container, while the
   * CLI keeps a writable config folder of its own.
   */
  function refreshLogin() {
    if (!dockerConfigDir) return;
    try {
      fs.mkdirSync(dockerConfigDir, { recursive: true });
      fs.copyFileSync(hostDockerConfig, path.join(dockerConfigDir, "config.json"));
    } catch (err) {
      if (err.code !== "ENOENT") log(`couldn't copy the docker login: ${err.message}`);
    }
  }

  async function webContainer() {
    const { project } = await composeProject();
    const ids = (await run("docker", ["ps", "-aq", "--filter", `label=${LABELS.project}=${project}`, "--filter", `label=${LABELS.service}=${SERVICE}`]))
      .split("\n")
      .filter(Boolean);
    if (!ids.length) throw new Error(`No "${SERVICE}" container in compose project "${project}"`);
    const c = await inspect(["inspect", ids[0]]);
    const ref = c.Config?.Image;
    if (!ref || !IMAGE_REF.test(ref)) throw new Error(`Unexpected image reference ${ref}`);
    return { imageId: c.Image, ref };
  }

  async function describeImage(ref) {
    const img = await inspect(["image", "inspect", ref]);
    const labels = img.Config?.Labels ?? {};
    return {
      id: img.Id,
      commit: labels[LABELS.commit] || null,
      message: labels[LABELS.message] || null,
      builtAt: labels[LABELS.created] || img.Created || null,
    };
  }

  /** Pulls the web image's tag and reports whether it now differs from what's running. */
  async function check() {
    checking ??= (async () => {
      try {
        const { imageId, ref } = await webContainer();
        refreshLogin();
        log(`checking ${ref}`);
        await run("docker", ["pull", "--quiet", ref]);
        const [current, latest] = await Promise.all([describeImage(imageId), describeImage(ref)]);
        lastCheck = { image: ref, current, latest, updateAvailable: current.id !== latest.id, checkedAt: new Date().toISOString() };
        log(lastCheck.updateAvailable ? `new version available: ${latest.commit ?? latest.id}` : "up to date");
        return lastCheck;
      } finally {
        checking = null;
      }
    })();
    return checking;
  }

  /**
   * Starts an update and returns straight away; the caller replies before the web
   * container goes down. Returns false if one is already running.
   */
  function startUpdate() {
    if (updating) return false;
    updating = true;
    lastUpdate = { startedAt: new Date().toISOString(), finishedAt: null, ok: null, error: null };
    // A short pause lets the reply reach the web app before its container is touched.
    setTimeout(() => void runUpdate(), startDelayMs);
    return true;
  }

  async function runUpdate() {
    try {
      const { project, workingDir, files } = await composeProject();
      const base = ["compose", "-p", project, "--project-directory", workingDir, ...files.flatMap((f) => ["-f", f])];
      refreshLogin();
      log("update: pulling web");
      await run("docker", [...base, "pull", SERVICE]);
      log("update: recreating web");
      await run("docker", [...base, "up", "-d", "--no-deps", SERVICE]);
      lastUpdate.ok = true;
      log("update: done");
      await pruneOldImages();
    } catch (err) {
      lastUpdate.ok = false;
      lastUpdate.error = err.message;
      log(`update failed: ${err.message}`);
    } finally {
      lastUpdate.finishedAt = new Date().toISOString();
      lastCheck = null;
      updating = false;
    }
  }

  /** The image that was just replaced is now untagged; drop it so updates don't fill the disk. */
  async function pruneOldImages() {
    try {
      await run("docker", ["image", "prune", "-f", "--filter", `label=${LABELS.source}=https://github.com/reeceanderson/mindchunk`]);
    } catch (err) {
      log(`prune failed: ${err.message}`);
    }
  }

  const status = () => ({ updating, lastUpdate, lastCheck });

  return { check, startUpdate, status, runUpdate };
}

function isSymlink(p) {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

/** "3-5" means from 03:00 until 05:00. "23-2" wraps past midnight. */
function inWindow(hours, date = new Date()) {
  const m = /^\s*(\d{1,2})\s*-\s*(\d{1,2})\s*$/.exec(hours ?? "");
  if (!m) return false;
  const [from, to] = [Number(m[1]), Number(m[2])];
  if (from > 23 || to > 24) return false;
  const h = date.getHours();
  return from <= to ? h >= from && h < to : h >= from || h < to;
}

module.exports = { createUpdater, inWindow };
