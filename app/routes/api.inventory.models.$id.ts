import { eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { models, ownedModels } from "../db/schema";
import { ownedModelUpdateSchema } from "../lib/schemas";
import { parseBody, readJson } from "../lib/validate.server";
import { badRequest, methodNotAllowed, notFound, noContent, idParam } from "../lib/api.server";

export async function action({ request, params }: { request: Request; params: { id: string } }) {
  const id = idParam(params);

  if (request.method === "PATCH") {
    const body = parseBody(ownedModelUpdateSchema, await readJson(request));
    // Checked up front so a bad modelId is the caller's 400, not a foreign-key
    // failure surfacing as a 500.
    if (
      body.modelId !== undefined &&
      !db.select({ id: models.id }).from(models).where(eq(models.id, body.modelId)).get()
    ) {
      return badRequest("model_not_found");
    }
    const [row] = await db
      .update(ownedModels)
      .set({ ...body, updatedAt: new Date().toISOString() })
      .where(eq(ownedModels.id, id))
      .returning();
    if (!row) {
      return notFound();
    }
    return Response.json(row);
  }

  if (request.method === "DELETE") {
    await db.delete(ownedModels).where(eq(ownedModels.id, id));
    return noContent();
  }

  return methodNotAllowed(["PATCH", "DELETE"]);
}

/** No GET here — without a loader React Router would answer a GET with a
 * 400, which reads as a bad request rather than the wrong method. */
export function loader() {
  return methodNotAllowed(["PATCH", "DELETE"]);
}
