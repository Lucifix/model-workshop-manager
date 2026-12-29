import { isNotNull } from "drizzle-orm";
import { db } from "../db/client.server";
import { models } from "../db/schema";
import { methodNotAllowed } from "../lib/api.server";
import { ignoringCase } from "../lib/sorting.server";

type TextColumn = typeof models.scale | typeof models.category | typeof models.difficulty;

// The add-model form keeps the first spelling of values that differ only in
// case, so the second sort key makes that pick predictable ("Armor" over
// "armor").
function distinct(column: TextColumn): string[] {
  return db
    .selectDistinct({ value: column })
    .from(models)
    .where(isNotNull(column))
    .orderBy(ignoringCase(column), column)
    .all()
    .map((r) => r.value!.trim())
    .filter(Boolean);
}

// Distinct values already used in the catalog, so the add-model form can
// offer "pick one you've used before" instead of making the user retype
// (and inevitably misspell) "Armor" for the fortieth time.
export async function loader() {
  return Response.json({
    scales: distinct(models.scale),
    categories: distinct(models.category),
    difficulties: distinct(models.difficulty),
  });
}

/** Read-only: any write method gets the same JSON 405 (with Allow) as the
 * rest of the API, instead of React Router's generic error body. */
export function action() {
  return methodNotAllowed(["GET", "HEAD"]);
}
