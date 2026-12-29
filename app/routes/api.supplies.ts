import { eq, and, like } from "drizzle-orm";
import { db } from "../db/client.server";
import { supplies } from "../db/schema";
import { supplyCreateSchema, supplyListQuerySchema } from "../lib/schemas";
import { parseBody, readJson, parseQuery } from "../lib/validate.server";
import { methodNotAllowed } from "../lib/api.server";
import { ignoringCase } from "../lib/sorting.server";

const LOW_STOCK_THRESHOLD = 1;

export async function loader({ request }: { request: Request }) {
  const { q, category, lowStock } = parseQuery(supplyListQuerySchema, request);

  const conditions = [];
  if (q?.trim()) {
    conditions.push(like(supplies.name, `%${q.trim()}%`));
  }
  if (category) {
    conditions.push(eq(supplies.category, category));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  let rows = db.select().from(supplies).where(where).orderBy(ignoringCase(supplies.name)).all();
  if (lowStock === "true") {
    rows = rows.filter((r) => r.quantity <= LOW_STOCK_THRESHOLD);
  }
  return Response.json(rows);
}

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return methodNotAllowed(["GET", "HEAD", "POST"]);
  }
  const body = parseBody(supplyCreateSchema, await readJson(request));
  const [row] = await db.insert(supplies).values(body).returning();
  return Response.json(row, { status: 201 });
}
