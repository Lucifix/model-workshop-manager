import { eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { shoppingListItems, paints } from "../db/schema";
import { shoppingListCreateSchema, shoppingListQuerySchema } from "../lib/schemas";
import { parseBody, readJson, parseQuery } from "../lib/validate.server";
import { methodNotAllowed } from "../lib/api.server";
import { requireReference } from "../lib/references.server";

export async function loader({ request }: { request: Request }) {
  const { purchased } = parseQuery(shoppingListQuerySchema, request);
  let rows = db
    .select({ item: shoppingListItems, paint: paints })
    .from(shoppingListItems)
    .leftJoin(paints, eq(shoppingListItems.paintId, paints.id))
    .all();
  if (purchased !== undefined) {
    const want = purchased === "true";
    rows = rows.filter((r) => r.item.purchased === want);
  }
  return Response.json(rows);
}

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return methodNotAllowed(["GET", "HEAD", "POST"]);
  }
  const body = parseBody(shoppingListCreateSchema, await readJson(request));
  requireReference(paints, body.paintId, "paint_not_found");
  const [row] = await db.insert(shoppingListItems).values(body).returning();
  return Response.json(row, { status: 201 });
}
