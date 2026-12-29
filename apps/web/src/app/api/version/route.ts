import { fail, json, withUser } from "@/lib/http";
import { checkForUpdate, runningVersion, startUpdate, updaterConfigured, updaterStatus } from "@/lib/version";

/**
 * GET: the running version and, through the updater, whether a newer image exists.
 *   ?refresh=1 skips the cache; ?quick=1 skips the registry check and reports only how an
 *   update is going (the page polls this while the app restarts).
 * POST: start an update.
 */
export const GET = withUser(async (_user, req) => {
  const params = new URL(req.url).searchParams;
  const current = runningVersion();
  const updater = updaterConfigured();
  if (!updater) return json({ current, updater });

  if (params.has("quick")) {
    const status = await updaterStatus().catch(() => null);
    return json({ current, updater, status });
  }
  try {
    return json({ current, updater, check: await checkForUpdate(params.has("refresh")) });
  } catch (err) {
    console.warn("[mindchunk] update check failed", (err as Error).message);
    return json({ current, updater, error: (err as Error).message });
  }
});

export const POST = withUser(async (user) => {
  if (!updaterConfigured()) return fail("The updater isn't set up on this server", 400);
  try {
    await startUpdate();
  } catch (err) {
    return fail((err as Error).message, 502);
  }
  console.log(`[mindchunk] update requested by ${user.email}`);
  return json({ status: "updating" }, 202);
});
