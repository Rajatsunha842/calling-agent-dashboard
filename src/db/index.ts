import "server-only";
import { openDatabase } from "./client";

// Reuse one connection across hot reloads in development.
const globalForDb = globalThis as unknown as { __db?: ReturnType<typeof openDatabase> };

export const db = globalForDb.__db ?? openDatabase();
if (process.env.NODE_ENV !== "production") globalForDb.__db = db;

export * as schema from "./schema";
