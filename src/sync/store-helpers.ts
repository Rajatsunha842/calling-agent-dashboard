import { eq, getTableColumns, sql } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import type { Db } from "../db/client";
import * as s from "../db/schema";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export function chunk<T>(rows: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));
}

/** For "insert or update": take every column from the new row except the ones listed. */
export function takeNewValues(table: SQLiteTable, keep: string[]) {
  return Object.fromEntries(
    Object.entries(getTableColumns(table))
      .filter(([property]) => !keep.includes(property))
      .map(([property, column]) => [property, sql.raw(`excluded."${column.name}"`)]),
  );
}

/**
 * The first real sync replaces the invented sample data. After that the
 * database is marked "live" and the seed script refuses to touch it.
 */
export function switchToLiveData(tx: Tx) {
  const mode = tx.select().from(s.appConfig).where(eq(s.appConfig.key, "data_mode")).get();
  if (mode?.value === "live") return false;
  for (const table of [
    s.calls, s.callAnswers, s.followUps, s.leads, s.teamLeads, s.sheetSettings, s.sheetCalls, s.payments, s.agents, s.agentDrafts, s.agentVersions, s.voices, s.subscription, s.syncRuns,
  ]) {
    tx.delete(table).run();
  }
  tx.insert(s.appConfig)
    .values({ key: "data_mode", value: "live" })
    .onConflictDoUpdate({ target: s.appConfig.key, set: { value: "live" } })
    .run();
  return true;
}
