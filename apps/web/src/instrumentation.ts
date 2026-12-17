export async function register() {
  // Only in the Node.js server runtime (not edge, not during the build).
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { startWorker } = await import("./lib/worker");
    startWorker();
  }
}
