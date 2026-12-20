import { eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { models, manufacturers, ownedModels, tags, modelTags } from "../db/schema";
import { modelCreateSchema, modelListQuerySchema } from "../lib/schemas";
import { parseBody, readJson, parseQuery } from "../lib/validate.server";
import { attachTags } from "../lib/modelTags.server";
import { duplicateModelConflict, findDuplicateModel } from "../lib/modelDuplicates.server";
import { methodNotAllowed } from "../lib/api.server";
import { requireReference } from "../lib/references.server";

export async function loader({ request }: { request: Request }) {
  const query = parseQuery(modelListQuerySchema, request);
  const { q, manufacturerId, scale, category, tag } = query;
  const barcode = query.barcode || undefined;

  let rows = db
    .select({ model: models, manufacturer: manufacturers })
    .from(models)
    .leftJoin(manufacturers, eq(models.manufacturerId, manufacturers.id))
    .all();

  if (q) {
    const needle = q.toLowerCase();
    rows = rows.filter(
      (r) =>
        r.model.name.toLowerCase().includes(needle) ||
        r.model.kitNumber.toLowerCase().includes(needle),
    );
  }
  if (barcode) {
    rows = rows.filter((r) => r.model.barcode === barcode);
  }
  if (manufacturerId) {
    rows = rows.filter((r) => r.model.manufacturerId === manufacturerId);
  }
  if (scale) {
    rows = rows.filter((r) => r.model.scale === scale);
  }
  if (category) {
    rows = rows.filter((r) => r.model.category === category);
  }

  const ownershipByModelId = new Map<number, (typeof ownedModels.$inferSelect)[]>();
  for (const row of db.select().from(ownedModels).all()) {
    const list = ownershipByModelId.get(row.modelId) ?? [];
    list.push(row);
    ownershipByModelId.set(row.modelId, list);
  }

  const tagRows = db
    .select({ modelId: modelTags.modelId, tag: tags })
    .from(modelTags)
    .leftJoin(tags, eq(modelTags.tagId, tags.id))
    .all();
  const tagsByModelId = new Map<number, { id: number; name: string }[]>();
  for (const r of tagRows) {
    if (!r.tag) {
      continue;
    }
    const list = tagsByModelId.get(r.modelId) ?? [];
    list.push(r.tag);
    tagsByModelId.set(r.modelId, list);
  }
  if (tag) {
    const modelIdsWithTag = new Set(
      tagRows.filter((r) => r.tag?.name === tag).map((r) => r.modelId),
    );
    rows = rows.filter((r) => modelIdsWithTag.has(r.model.id));
  }

  return Response.json(
    rows.map((r) => ({
      ...r,
      ownership: ownershipByModelId.get(r.model.id) ?? [],
      tags: tagsByModelId.get(r.model.id) ?? [],
    })),
  );
}

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return methodNotAllowed(["GET", "HEAD", "POST"]);
  }
  const body = parseBody(modelCreateSchema, await readJson(request));
  const { tagNames, ...modelData } = body;
  requireReference(manufacturers, modelData.manufacturerId, "manufacturer_not_found");
  const existing = findDuplicateModel(modelData.manufacturerId, modelData.kitNumber);
  if (existing) {
    return duplicateModelConflict(existing);
  }
  const [row] = await db
    .insert(models)
    .values({ ...modelData, source: modelData.source ?? "manual" })
    .returning();
  if (tagNames && tagNames.length > 0) {
    await attachTags(row!.id, tagNames);
  }
  return Response.json(row, { status: 201 });
}
