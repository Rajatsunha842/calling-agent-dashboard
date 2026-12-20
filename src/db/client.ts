import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";

export function databasePath() {
  return path.resolve(/* turbopackIgnore: true */ process.env.DATABASE_PATH ?? "./data/dashboard.db");
}

/** Opens the SQLite file. Used by the app and by the scripts. */
export function openDatabase() {
  const file = databasePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite, { schema });
}

export type Db = ReturnType<typeof openDatabase>;

// One shared connection for the running app (also across hot reloads).
const globalForDb = globalThis as unknown as { __dashboardDb?: Db };

export function getDb(): Db {
  globalForDb.__dashboardDb ??= openDatabase();
  return globalForDb.__dashboardDb;
}
