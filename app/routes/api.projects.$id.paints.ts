import { eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { projectPaints, paints, projects } from "../db/schema";
import { projectPaintCreateSchema } from "../lib/schemas";
import { parseBody, readJson } from "../lib/validate.server";
import { conflict, idParam, methodNotAllowed } from "../lib/api.server";
import { requireReference, requireRow } from "../lib/references.server";

export async function action({ request, params }: { request: Request; params: { id: string } }) {
  if (request.method !== "POST") {
    return methodNotAllowed(["POST"]);
  }
  const id = idParam(params);
  requireRow(projects, id);
  const body = parseBody(projectPaintCreateSchema, await readJson(request));
  requireReference(paints, body.paintId, "paint_not_found");

  const existing = db
    .select()
    .from(projectPaints)
    .where(eq(projectPaints.projectId, id))
    .all()
    .find((r) => r.paintId === body.paintId);
  if (existing) {
    return conflict("already_linked");
  }

  const [row] = await db
    .insert(projectPaints)
    .values({ ...body, projectId: id })
    .returning();
  return Response.json(row, { status: 201 });
}

/** No GET here — without a loader React Router would answer a GET with a
 * 400, which reads as a bad request rather than the wrong method. */
export function loader() {
  return methodNotAllowed(["POST"]);
}
