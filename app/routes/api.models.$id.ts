import { eq } from "drizzle-orm";
import { rm } from "node:fs";
import { join } from "node:path";
import { db } from "../db/client.server";
import {
  models,
  manufacturers,
  modelPaints,
  paints,
  paintInventory,
  ownedModels,
  projects,
  tags,
  modelTags,
} from "../db/schema";
import { modelUpdateSchema } from "../lib/schemas";
import { parseBody, readJson } from "../lib/validate.server";
import { paintAvailability } from "../lib/paintAvailability";
import { resolveCoverPhotoUrls } from "../lib/coverPhotos.server";
import { conflict, notFound, noContent, idParam, methodNotAllowed } from "../lib/api.server";
import { attachTags } from "../lib/modelTags.server";
import { duplicateModelConflict, findDuplicateModel } from "../lib/modelDuplicates.server";
import { requireReference } from "../lib/references.server";
import { UPLOAD_DIR } from "../lib/upload.server";

export async function loader({ params }: { params: { id: string } }) {
  const id = idParam(params);
  const model = db.select().from(models).where(eq(models.id, id)).get();
  if (!model) {
    return notFound();
  }
  const manufacturer = db
    .select()
    .from(manufacturers)
    .where(eq(manufacturers.id, model.manufacturerId))
    .get();

  const requiredPaints = db
    .select({ modelPaint: modelPaints, paint: paints })
    .from(modelPaints)
    .leftJoin(paints, eq(modelPaints.paintId, paints.id))
    .where(eq(modelPaints.modelId, id))
    .all();

  const ownedPaintIds = new Set(
    db
      .select({ paintId: paintInventory.paintId })
      .from(paintInventory)
      .all()
      .filter((r) => r.paintId != null)
      .map((r) => r.paintId as number),
  );

  const ownership = db.select().from(ownedModels).where(eq(ownedModels.modelId, id)).all();
  const projectHistory = db.select().from(projects).where(eq(projects.modelId, id)).all();
  const coverPhotoUrls = resolveCoverPhotoUrls(projectHistory);

  const modelTagRows = db
    .select({ tag: tags })
    .from(modelTags)
    .leftJoin(tags, eq(modelTags.tagId, tags.id))
    .where(eq(modelTags.modelId, id))
    .all();

  return Response.json({
    ...model,
    manufacturer,
    tags: modelTagRows
      .map((r) => r.tag)
      .filter((t): t is { id: number; name: string } => t != null),
    requiredPaints: requiredPaints.map((r) => ({
      ...r.paint,
      usage: r.modelPaint.usage,
      confidence: r.modelPaint.confidence,
      owned: r.paint ? ownedPaintIds.has(r.paint.id) : false,
    })),
    availability: paintAvailability(
      requiredPaints.map((r) => (r.paint ? ownedPaintIds.has(r.paint.id) : false)),
    ),
    ownership,
    projects: projectHistory.map((p) => ({ ...p, coverPhotoUrl: coverPhotoUrls.get(p.id) })),
  });
}

export async function action({ request, params }: { request: Request; params: { id: string } }) {
  const id = idParam(params);

  if (request.method === "PATCH") {
    const body = parseBody(modelUpdateSchema, await readJson(request));
    const { tagNames, ...modelData } = body;
    requireReference(manufacturers, modelData.manufacturerId, "manufacturer_not_found");
    if (modelData.manufacturerId !== undefined || modelData.kitNumber !== undefined) {
      const current = db.select().from(models).where(eq(models.id, id)).get();
      if (!current) {
        return notFound();
      }
      const existing = findDuplicateModel(
        modelData.manufacturerId ?? current.manufacturerId,
        modelData.kitNumber ?? current.kitNumber,
        id,
      );
      if (existing) {
        return duplicateModelConflict(existing);
      }
    }
    const [row] = await db
      .update(models)
      .set({ ...modelData, updatedAt: new Date().toISOString() })
      .where(eq(models.id, id))
      .returning();
    if (!row) {
      return notFound();
    }
    if (tagNames) {
      await db.delete(modelTags).where(eq(modelTags.modelId, id));
      if (tagNames.length > 0) {
        await attachTags(id, tagNames);
      }
    }
    return Response.json(row);
  }

  if (request.method === "DELETE") {
    // Owned entries and builds point at the kit without ON DELETE CASCADE, so
    // deleting it anyway would fail SQLite's foreign-key check with a 500.
    // Same 409 as deleting a paint that's still in use.
    const blockers: string[] = [];
    const ownedCount = db
      .select()
      .from(ownedModels)
      .where(eq(ownedModels.modelId, id))
      .all().length;
    if (ownedCount > 0) {
      blockers.push(`${ownedCount} owned ${ownedCount === 1 ? "entry" : "entries"}`);
    }
    const buildCount = db.select().from(projects).where(eq(projects.modelId, id)).all().length;
    if (buildCount > 0) {
      blockers.push(`${buildCount} build${buildCount === 1 ? "" : "s"}`);
    }
    if (blockers.length > 0) {
      return conflict(
        "in_use",
        `Can't delete — still referenced by ${blockers.join(", ")}. Remove those first.`,
      );
    }
    await db.delete(models).where(eq(models.id, id));
    // Box photo and instructions PDF — best-effort, as for a build's photos.
    rm(join(UPLOAD_DIR, "models", String(id)), { recursive: true, force: true }, () => {});
    return noContent();
  }

  return methodNotAllowed(["GET", "HEAD", "PATCH", "DELETE"]);
}
