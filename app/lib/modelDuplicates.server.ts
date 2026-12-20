import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "../db/client.server";
import { models } from "../db/schema";
import { conflict } from "./api.server";

// Case- and whitespace-insensitive to match the add-model form's own live
// check: "MM-123" and "mm-123 " from the same manufacturer are the same kit.
// Not a unique index, because existing databases may already hold duplicates
// that a migration would have to resolve first.
export function findDuplicateModel(
  manufacturerId: number,
  kitNumber: string,
  excludeModelId?: number,
) {
  return db
    .select()
    .from(models)
    .where(
      and(
        eq(models.manufacturerId, manufacturerId),
        sql`lower(trim(${models.kitNumber})) = lower(trim(${kitNumber}))`,
        excludeModelId === undefined ? undefined : ne(models.id, excludeModelId),
      ),
    )
    .get();
}

export function duplicateModelConflict(existing: typeof models.$inferSelect) {
  return conflict(
    "duplicate_model",
    `"${existing.name}" (${existing.kitNumber}) from this manufacturer is already in your catalog.`,
    { existingModelId: existing.id },
  );
}
