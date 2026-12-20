import "server-only";
import { count, desc, eq } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import { db, schema } from "@/db";

export type SyncStatus = {
  /** True while the database holds the invented sample data. */
  sampleData: boolean;
  lastSyncedAt: number | null;
  lastSyncOk: boolean;
  lastSyncMessage: string | null;
};

export function getSyncStatus(): SyncStatus {
  const mode = db.select().from(schema.appConfig).where(eq(schema.appConfig.key, "data_mode")).get();
  const lastOk = db
    .select()
    .from(schema.syncRuns)
    .where(eq(schema.syncRuns.ok, true))
    .orderBy(desc(schema.syncRuns.finishedAt))
    .limit(1)
    .get();
  const latest = db.select().from(schema.syncRuns).orderBy(desc(schema.syncRuns.startedAt)).limit(1).get();
  return {
    sampleData: mode?.value === "sample",
    lastSyncedAt: lastOk?.finishedAt?.getTime() ?? null,
    lastSyncOk: latest ? latest.ok : true,
    lastSyncMessage: latest?.message ?? null,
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
  };
}
