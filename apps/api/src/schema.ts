import type { Pattern, ProjectRecord } from "@knitlog/core";
import { foreignKey, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const patterns = sqliteTable(
  "patterns",
  {
    id: text().notNull(),
    version: integer().notNull(),
    importedAt: text("imported_at").notNull(),
    pattern: text({ mode: "json" }).$type<Pattern>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.id, t.version] })],
);

/** One row: which database this is. */
export const server = sqliteTable("server", { id: text().primaryKey() });

export const projects = sqliteTable(
  "projects",
  {
    id: text().primaryKey(),
    // Copied from the record, so that the database refuses to lose a pattern in use.
    patternId: text("pattern_id").notNull(),
    patternVersion: integer("pattern_version").notNull(),
    record: text({ mode: "json" }).$type<ProjectRecord>().notNull(),
  },
  (t) => [foreignKey({ columns: [t.patternId, t.patternVersion], foreignColumns: [patterns.id, patterns.version] })],
);
