import { getDb } from "../db/client";
import { connectedSources, runSync } from "./run";

const state = globalThis as unknown as { __syncTimer?: ReturnType<typeof setInterval> };

/** Starts the background sync. Called once when the server starts. */
export function startScheduler() {
  if (state.__syncTimer) return;
  const minutes = Math.max(1, Number(process.env.SYNC_INTERVAL_MINUTES) || 5);

  const tick = async () => {
    if (connectedSources().length === 0) return;
    try {
      const result = await runSync(getDb());
      if (result.status === "done" && !result.ok) {
        for (const r of result.results.filter((r) => !r.ok)) console.warn(`[sync] ${r.source}: ${r.message}`);
      }
    } catch (error) {
      console.error("[sync] failed", error);
    }
  };

  state.__syncTimer = setInterval(tick, minutes * 60_000);
  state.__syncTimer.unref?.();
  setTimeout(tick, 5_000).unref?.();
  console.log(`[sync] background sync every ${minutes} minute${minutes === 1 ? "" : "s"}`);
}
