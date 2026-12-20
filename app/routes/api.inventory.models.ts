import { eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { ownedModels, models } from "../db/schema";
import { ownedModelCreateSchema } from "../lib/schemas";
import { parseBody, readJson } from "../lib/validate.server";
import { methodNotAllowed } from "../lib/api.server";
import { requireReference } from "../lib/references.server";

export async function loader() {
  return Response.json(
    db
      .select({ owned: ownedModels, model: models })
      .from(ownedModels)
      .leftJoin(models, eq(ownedModels.modelId, models.id))
      .all(),
  );
}

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return methodNotAllowed(["GET", "HEAD", "POST"]);
  }
  const body = parseBody(ownedModelCreateSchema, await readJson(request));
  requireReference(models, body.modelId, "model_not_found");
  const [row] = await db.insert(ownedModels).values(body).returning();
  return Response.json(row, { status: 201 });
}
