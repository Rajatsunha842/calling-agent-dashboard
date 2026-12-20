import "server-only";
import { and, count, desc, eq, ne } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import { db, schema } from "@/db";

export type SyncStatus = {
  /** True while the database holds the invented sample data. */
  sampleData: boolean;
  /** When the newest successful sync finished. */
  lastSyncedAt: number | null;
  /** What went wrong on the latest try, if it failed. */
  problem: string | null;
};

export function getSyncStatus(): SyncStatus {
  const mode = db.select().from(schema.appConfig).where(eq(schema.appConfig.key, "data_mode")).get();
  const sampleData = mode?.value === "sample";
  const lastOk = db
    .select()
    .from(schema.syncRuns)
    .where(and(eq(schema.syncRuns.ok, true), ne(schema.syncRuns.source, "sample")))
    .orderBy(desc(schema.syncRuns.finishedAt))
    .limit(1)
    .get();
  // The latest try of each source: any that failed is a problem to show.
  const problems: string[] = [];
  for (const source of ["sheet", "elevenlabs"]) {
    const latest = db
      .select()
      .from(schema.syncRuns)
      .where(eq(schema.syncRuns.source, source))
      .orderBy(desc(schema.syncRuns.id))
      .limit(1)
      .get();
    if (latest && !latest.ok && latest.message) problems.push(latest.message);
  }
  return {
    sampleData,
    lastSyncedAt: lastOk?.finishedAt?.getTime() ?? null,
    problem: problems.length ? problems.join(" ") : null,
  };
}

export function getRecordCounts() {
  const n = (table: SQLiteTable) => db.select({ value: count() }).from(table).get()?.value ?? 0;
  return {
    leads: n(schema.leads),
    calls: n(schema.calls),
    callAnswers: n(schema.callAnswers),
    followUps: n(schema.followUps),
    agents: n(schema.agents),
    voices: n(schema.voices),
    settings: n(schema.sheetSettings),
    sheetCalls: n(schema.sheetCalls),
    payments: n(schema.payments),
  };
}
