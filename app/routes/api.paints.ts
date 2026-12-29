import { eq, and, or, like, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "../db/client.server";
import { paints, paintInventory, manufacturers } from "../db/schema";
import { paintCreateSchema, paintListQuerySchema, PAINTS_DEFAULT_PAGE_SIZE } from "../lib/schemas";
import { parseBody, readJson, parseQuery } from "../lib/validate.server";
import { methodNotAllowed } from "../lib/api.server";
import { ignoringCase } from "../lib/sorting.server";
import { requireReference } from "../lib/references.server";

export async function loader({ request }: { request: Request }) {
  const {
    q,
    manufacturerId,
    type,
    status,
    limit = PAINTS_DEFAULT_PAGE_SIZE,
    offset = 0,
  } = parseQuery(paintListQuerySchema, request);

  const conditions = [];
  if (q?.trim()) {
    const needle = `%${q.trim()}%`;
    conditions.push(or(like(paints.name, needle), like(paints.productCode, needle)));
  }
  if (manufacturerId) {
    conditions.push(eq(paints.manufacturerId, manufacturerId));
  }
  if (type) {
    conditions.push(eq(paints.type, type));
  }

  if (status === "owned" || status === "not_owned") {
    const ownedIds = db
      .selectDistinct({ paintId: paintInventory.paintId })
      .from(paintInventory)
      .all()
      .map((r) => r.paintId);
    if (status === "owned") {
      conditions.push(ownedIds.length > 0 ? inArray(paints.id, ownedIds) : sql`0`);
    } else if (ownedIds.length > 0) {
      conditions.push(notInArray(paints.id, ownedIds));
    }
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const page = db
    .select({ paint: paints, manufacturer: manufacturers })
    .from(paints)
    .leftJoin(manufacturers, eq(paints.manufacturerId, manufacturers.id))
    .where(where)
    // Many brands share a name like "White"; without the id, tied rows could
    // repeat or go missing between pages.
    .orderBy(ignoringCase(paints.name), paints.id)
    .limit(limit + 1)
    .offset(offset)
    .all();

  const hasMore = page.length > limit;
  const rows = hasMore ? page.slice(0, limit) : page;

  const paintIds = rows.map((r) => r.paint.id);
  const inventoryByPaintId = new Map<number, (typeof paintInventory.$inferSelect)[]>();
  if (paintIds.length > 0) {
    for (const row of db
      .select()
      .from(paintInventory)
      .where(inArray(paintInventory.paintId, paintIds))
      .all()) {
      const list = inventoryByPaintId.get(row.paintId) ?? [];
      list.push(row);
      inventoryByPaintId.set(row.paintId, list);
    }
  }

  return Response.json({
    rows: rows.map((r) => ({ ...r, inventory: inventoryByPaintId.get(r.paint.id) ?? [] })),
    hasMore,
  });
}

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return methodNotAllowed(["GET", "HEAD", "POST"]);
  }
  const body = parseBody(paintCreateSchema, await readJson(request));
  requireReference(manufacturers, body.manufacturerId, "manufacturer_not_found");
  const [row] = await db
    .insert(paints)
    .values({ ...body, source: body.source ?? "manual" })
    .returning();
  return Response.json(row, { status: 201 });
}
