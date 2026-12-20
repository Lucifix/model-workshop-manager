import { eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { paintInventory, paints } from "../db/schema";
import { paintInventoryCreateSchema, paintInventoryListQuerySchema } from "../lib/schemas";
import { parseBody, readJson, parseQuery } from "../lib/validate.server";
import { methodNotAllowed } from "../lib/api.server";
import { requireReference } from "../lib/references.server";

export async function loader({ request }: { request: Request }) {
  const { status, fillLevel } = parseQuery(paintInventoryListQuerySchema, request);

  let rows = db
    .select({ inventory: paintInventory, paint: paints })
    .from(paintInventory)
    .leftJoin(paints, eq(paintInventory.paintId, paints.id))
    .all();
  if (status) {
    rows = rows.filter((r) => r.inventory.status === status);
  }
  if (fillLevel) {
    rows = rows.filter((r) => r.inventory.fillLevel === fillLevel);
  }
  return Response.json(rows);
}

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return methodNotAllowed(["GET", "HEAD", "POST"]);
  }
  const body = parseBody(paintInventoryCreateSchema, await readJson(request));
  requireReference(paints, body.paintId, "paint_not_found");
  const [row] = await db.insert(paintInventory).values(body).returning();
  return Response.json(row, { status: 201 });
}
