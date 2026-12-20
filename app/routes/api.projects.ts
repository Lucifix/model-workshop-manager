import { eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { projects, models } from "../db/schema";
import { projectCreateSchema, projectListQuerySchema } from "../lib/schemas";
import { parseBody, readJson, parseQuery } from "../lib/validate.server";
import { resolveCoverPhotoUrls } from "../lib/coverPhotos.server";
import { methodNotAllowed } from "../lib/api.server";
import { requireReference } from "../lib/references.server";

export async function loader({ request }: { request: Request }) {
  const { status } = parseQuery(projectListQuerySchema, request);

  let rows = db
    .select({ project: projects, model: models })
    .from(projects)
    .leftJoin(models, eq(projects.modelId, models.id))
    .all();
  if (status) {
    rows = rows.filter((r) => r.project.status === status);
  }

  const coverPhotoUrls = resolveCoverPhotoUrls(rows.map((r) => r.project));
  return Response.json(
    rows.map((r) => ({ ...r, coverPhotoUrl: coverPhotoUrls.get(r.project.id) })),
  );
}

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return methodNotAllowed(["GET", "HEAD", "POST"]);
  }
  const body = parseBody(projectCreateSchema, await readJson(request));
  requireReference(models, body.modelId, "model_not_found");
  const [row] = await db.insert(projects).values(body).returning();
  return Response.json(row, { status: 201 });
}
