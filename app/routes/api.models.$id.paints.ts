import { eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { models, modelPaints, paints } from "../db/schema";
import { modelPaintCreateSchema } from "../lib/schemas";
import { parseBody, readJson } from "../lib/validate.server";
import { notFound, conflict, idParam, methodNotAllowed } from "../lib/api.server";
import { requireReference } from "../lib/references.server";

export async function action({ request, params }: { request: Request; params: { id: string } }) {
  if (request.method !== "POST") {
    return methodNotAllowed(["POST"]);
  }
  const id = idParam(params);
  const model = db.select().from(models).where(eq(models.id, id)).get();
  if (!model) {
    return notFound();
  }

  const body = parseBody(modelPaintCreateSchema, await readJson(request));
  requireReference(paints, body.paintId, "paint_not_found");

  const existing = db
    .select()
    .from(modelPaints)
    .where(eq(modelPaints.modelId, id))
    .all()
    .find((r) => r.paintId === body.paintId);
  if (existing) {
    return conflict("already_linked");
  }

  const [row] = await db
    .insert(modelPaints)
    .values({ ...body, modelId: id, source: "manual" })
    .returning();
  return Response.json(row, { status: 201 });
}

/** No GET here — without a loader React Router would answer a GET with a
 * 400, which reads as a bad request rather than the wrong method. */
export function loader() {
  return methodNotAllowed(["POST"]);
}
