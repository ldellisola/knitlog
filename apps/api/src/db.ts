import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import Sqlite from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { server } from "./schema.ts";

export type Database = ReturnType<typeof openDatabase>;

/** Opens a database file, or ":memory:", and brings its tables up to date. */
export function openDatabase(file: string) {
  const sqlite = new Sqlite(file);
  sqlite.pragma("journal_mode = WAL");
  // The app forgets a change once we confirm it, so a confirmed change must survive a power cut.
  sqlite.pragma("synchronous = FULL");
  const db = drizzle(sqlite);
  // Migrations that rebuild a table need foreign keys off.
  sqlite.pragma("foreign_keys = OFF");
  migrate(db, { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
  sqlite.pragma("foreign_keys = ON");
  if (!db.select().from(server).get()) db.insert(server).values({ id: randomUUID() }).run();
  return db;
}
