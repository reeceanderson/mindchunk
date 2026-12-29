import "server-only";

/**
 * What version is running, and whether a newer image is waiting. The running version is
 * baked into the image at build time. The newest one comes from the updater sidecar,
 * which holds the server's registry login; the browser never talks to GitHub.
 */

export type Version = { commit: string; message: string | null; builtAt: string | null };
export type ImageInfo = { id: string; commit: string | null; message: string | null; builtAt: string | null };
export type UpdateRun = { startedAt: string; finishedAt: string | null; ok: boolean | null; error: string | null };
export type CheckResult = { updateAvailable: boolean; latest: ImageInfo; checkedAt: string };
export type UpdaterStatus = { updating: boolean; lastUpdate: UpdateRun | null };

// Long enough not to hammer the registry, short enough that a fresh build shows up soon.
const CACHE_MS = 5 * 60_000;
// A check pulls the new image, which can take a while on a slow line.
const CHECK_TIMEOUT_MS = 3 * 60_000;
const QUICK_TIMEOUT_MS = 5_000;

export function runningVersion(): Version {
  return {
    commit: process.env.APP_COMMIT || "dev",
    message: process.env.APP_COMMIT_MESSAGE || null,
    builtAt: process.env.APP_BUILT_AT || null,
  };
}

export const updaterConfigured = () => Boolean(process.env.UPDATER_URL && process.env.UPDATER_TOKEN);

async function callUpdater<T>(path: string, init: RequestInit, timeoutMs: number): Promise<T> {
  const res = await fetch(new URL(path, process.env.UPDATER_URL), {
    ...init,
    headers: { Authorization: `Bearer ${process.env.UPDATER_TOKEN}` },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Updater answered ${res.status}`);
  return data;
}

let cached: { at: number; result: CheckResult } | null = null;
let inFlight: Promise<CheckResult> | null = null;

/** Asks the updater for the newest image. Cached, and shared between callers meanwhile. */
export async function checkForUpdate(fresh = false): Promise<CheckResult> {
  if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.result;
  inFlight ??= callUpdater<CheckResult>("/check", {}, CHECK_TIMEOUT_MS)
    .then((r) => {
      const result = { updateAvailable: r.updateAvailable, latest: r.latest, checkedAt: r.checkedAt };
      cached = { at: Date.now(), result };
      return result;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** Whether an update is running, and how the last one went. Cheap: no registry call. */
export async function updaterStatus(): Promise<UpdaterStatus> {
  const { updating, lastUpdate } = await callUpdater<UpdaterStatus>("/status", {}, QUICK_TIMEOUT_MS);
  return { updating, lastUpdate };
}

/** Tells the updater to pull and restart the web container. It answers before doing so. */
export async function startUpdate(): Promise<void> {
  await callUpdater("/update", { method: "POST" }, QUICK_TIMEOUT_MS);
  cached = null;
}
