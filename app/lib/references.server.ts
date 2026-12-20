import { eq } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import { db } from "../db/client.server";
import { badRequest, notFound } from "./api.server";

type TableWithId = SQLiteTable & { id: SQLiteColumn };

function exists(table: TableWithId, id: number): boolean {
  return db.select({ id: table.id }).from(table).where(eq(table.id, id)).get() !== undefined;
}

/** Throws a 400 when a body field points at a row that doesn't exist.
 * Without it the insert trips SQLite's foreign-key check and the caller gets
 * a 500, as if the server were at fault. `undefined`/`null` pass: that's an
 * omitted or cleared optional reference, not a dangling one. */
export function requireReference(
  table: TableWithId,
  id: number | null | undefined,
  error: string,
): void {
  if (id != null && !exists(table, id)) {
    throw badRequest(error);
  }
}

/** Throws a 404 when the row named in the URL doesn't exist. */
export function requireRow(table: TableWithId, id: number): void {
  if (!exists(table, id)) {
    throw notFound();
  }
}
