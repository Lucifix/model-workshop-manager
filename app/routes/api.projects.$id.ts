import { eq } from "drizzle-orm";
import { rm } from "node:fs";
import { join } from "node:path";
import { db } from "../db/client.server";
import {
  projects,
  models,
  buildLogEntries,
  projectPhotos,
  projectPaints,
  paints,
} from "../db/schema";
import { projectUpdateSchema } from "../lib/schemas";
import { parseBody, readJson } from "../lib/validate.server";
import { notFound, badRequest, idParam, noContent, methodNotAllowed } from "../lib/api.server";
import { requireReference } from "../lib/references.server";
import { UPLOAD_DIR } from "../lib/upload.server";

export async function loader({ params }: { params: { id: string } }) {
  const id = idParam(params);
  const project = db.select().from(projects).where(eq(projects.id, id)).get();
  if (!project) {
    return notFound();
  }
  const model = db.select().from(models).where(eq(models.id, project.modelId)).get();
  const log = db
    .select()
    .from(buildLogEntries)
    .where(eq(buildLogEntries.projectId, id))
    .all()
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
  const photos = db.select().from(projectPhotos).where(eq(projectPhotos.projectId, id)).all();
  const usedPaints = db
    .select({ projectPaint: projectPaints, paint: paints })
    .from(projectPaints)
    .leftJoin(paints, eq(projectPaints.paintId, paints.id))
    .where(eq(projectPaints.projectId, id))
    .all();
  return Response.json({ ...project, model, log, photos, usedPaints });
}

export async function action({ request, params }: { request: Request; params: { id: string } }) {
  const id = idParam(params);

  if (request.method === "DELETE") {
    const [deleted] = await db.delete(projects).where(eq(projects.id, id)).returning();
    if (!deleted) {
      return notFound();
    }
    // Log entries, photo rows and paint links cascade in the schema; the photo
    // files don't, so drop the build's upload folder too (best-effort, as for a single photo).
    rm(join(UPLOAD_DIR, "projects", String(id)), { recursive: true, force: true }, () => {});
    return noContent();
  }

  if (request.method !== "PATCH") {
    return methodNotAllowed(["GET", "HEAD", "PATCH", "DELETE"]);
  }

  const body = parseBody(projectUpdateSchema, await readJson(request));

  const existing = db.select().from(projects).where(eq(projects.id, id)).get();
  if (!existing) {
    return notFound();
  }

  requireReference(models, body.modelId, "model_not_found");

  if (body.coverPhotoId != null) {
    const photo = db
      .select()
      .from(projectPhotos)
      .where(eq(projectPhotos.id, body.coverPhotoId))
      .get();
    if (!photo || photo.projectId !== id) {
      return badRequest("invalid_cover_photo");
    }
  }

  const now = new Date().toISOString();
  const patch: typeof body & { startedAt?: string; completedAt?: string } = { ...body };
  // Minimize manual data entry: a status transition sets the matching
  // timestamp automatically, the first time only — never overwrites a value already set.
  if (body.status === "In Progress" && !existing.startedAt && !body.startedAt) {
    patch.startedAt = now;
  }
  if (body.status === "Completed" && !existing.completedAt && !body.completedAt) {
    patch.completedAt = now;
  }

  const [row] = await db
    .update(projects)
    .set({ ...patch, updatedAt: now })
    .where(eq(projects.id, id))
    .returning();
  return Response.json(row);
}
