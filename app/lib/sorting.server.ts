import { sql } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";

// SQLite compares text byte by byte by default, which puts every lowercase
// name after "Z" ("ak Interactive" below "Zvezda").
export function ignoringCase(column: AnySQLiteColumn) {
  return sql`${column} collate nocase`;
}
