import { and, eq } from "drizzle-orm";
import { unlink } from "node:fs";
import { join } from "node:path";
import { db } from "../db/client.server";
import { projectPhotos } from "../db/schema";
import { projectPhotoUpdateSchema } from "../lib/schemas";
import { parseBody } from "../lib/validate.server";
import { notFound, noContent, idParam, methodNotAllowed } from "../lib/api.server";
import { UPLOAD_DIR } from "../lib/upload.server";

export async function action({
  request,
  params,
}: {
  request: Request;
  params: { id: string; photoId: string };
}) {
  const photoId = idParam(params, "photoId");

  if (request.method === "PATCH") {
    const projectId = idParam(params);
    const { caption } = parseBody(projectPhotoUpdateSchema, await request.json());
    // Blank counts as "no caption": the Lightbox only hides the caption line when it's falsy.
    const [row] = await db
      .update(projectPhotos)
      .set({ caption: caption?.trim() || null })
      .where(and(eq(projectPhotos.id, photoId), eq(projectPhotos.projectId, projectId)))
      .returning();
    if (!row) {
      return notFound();
    }
    return Response.json(row);
  }

  if (request.method !== "DELETE") {
    return methodNotAllowed();
  }

  const photo = db.select().from(projectPhotos).where(eq(projectPhotos.id, photoId)).get();
  if (!photo) {
    return notFound();
  }

  await db.delete(projectPhotos).where(eq(projectPhotos.id, photoId));
  unlink(join(UPLOAD_DIR, photo.filename), () => {
    // best-effort — the DB row is the source of truth; a missing file is not an error
  });
  return noContent();
}
