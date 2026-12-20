import "server-only";
import { getDb } from "./client";

export const db = getDb();

export * as schema from "./schema";
