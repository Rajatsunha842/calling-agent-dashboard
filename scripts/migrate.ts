import "./env";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { databasePath, openDatabase } from "../src/db/client";

// Creates the database file if needed and brings its tables up to date.
const db = openDatabase();
migrate(db, { migrationsFolder: "./drizzle" });
console.log(`Database ready at ${databasePath()}`);
