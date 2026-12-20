/**
 * Runs a sync: pulls a fresh copy from every connected source and records
 * how it went. Everything here only READS from Google and ElevenLabs.
 */
import { desc, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import * as s from "../db/schema";
import { elevenLabsConfig } from "./elevenlabs/client";
import { syncElevenLabs } from "./elevenlabs/sync";
import { sheetConfig } from "./sheet/client";
import { syncSheet } from "./sheet/sync";

export type SourceName = "sheet" | "elevenlabs";
export type SourceResult = { source: SourceName; ok: boolean; message: string };
export type SyncResult =
  | { status: "done"; ok: boolean; results: SourceResult[] }
  | { status: "busy" }
  | { status: "not_connected" };

type Source = {
  name: SourceName;
  label: string;
  isConnected: () => boolean;
  run: (db: Db) => Promise<{ ok: boolean; message: string }>;
};

export const SOURCES: Source[] = [
  { name: "sheet", label: "Google Sheet", isConnected: () => sheetConfig() !== null, run: syncSheet },
  { name: "elevenlabs", label: "ElevenLabs", isConnected: () => elevenLabsConfig() !== null, run: (db) => syncElevenLabs(db) },
];

export function connectedSources() {
  return SOURCES.filter((source) => source.isConnected());
}

// Only one sync at a time, also across hot reloads.
const lock = globalThis as unknown as { __syncRunning?: boolean };

function plainError(error: unknown) {
  if (error instanceof Error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") return "The request took too long and was stopped.";
    if (error.message === "fetch failed") return "Could not reach the service. Check the internet connection.";
    return error.message;
  }
  return "Something unexpected went wrong.";
}

export async function runSync(db: Db): Promise<SyncResult> {
  const sources = connectedSources();
  if (sources.length === 0) return { status: "not_connected" };
  if (lock.__syncRunning) return { status: "busy" };
  lock.__syncRunning = true;
  try {
    const results: SourceResult[] = [];
    for (const source of sources) {
      const startedAt = new Date();
      let outcome: { ok: boolean; message: string };
      try {
        outcome = await source.run(db);
      } catch (error) {
        outcome = { ok: false, message: plainError(error) };
      }
      // Recorded after the run, because the first real sync clears the sample data.
      db.insert(s.syncRuns)
        .values({ source: source.name, startedAt, finishedAt: new Date(), ok: outcome.ok, message: outcome.message })
        .run();
      results.push({ source: source.name, ...outcome });
    }
    pruneHistory(db);
    return { status: "done", ok: results.every((r) => r.ok), results };
  } finally {
    lock.__syncRunning = false;
  }
}

/** Keep the sync log small: the newest 500 entries per source. */
function pruneHistory(db: Db) {
  for (const source of SOURCES) {
    const cutoff = db
      .select({ id: s.syncRuns.id })
      .from(s.syncRuns)
      .where(eq(s.syncRuns.source, source.name))
      .orderBy(desc(s.syncRuns.id))
      .limit(1)
      .offset(500)
      .get();
    if (cutoff) db.$client.prepare("delete from sync_runs where source = ? and id <= ?").run(source.name, cutoff.id);
  }
}
