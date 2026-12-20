export async function register() {
  // The background sync only belongs in the real server, not in build steps.
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { startScheduler } = await import("./sync/scheduler");
    startScheduler();
  }
}
