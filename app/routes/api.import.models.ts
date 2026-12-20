import { db } from "../db/client.server";
import { models } from "../db/schema";
import { readUploadedRows, type ImportResult } from "../lib/csv.server";
import { findDuplicateModel } from "../lib/modelDuplicates.server";
import { isHttpUrl } from "../lib/schemas";
import { methodNotAllowed } from "../lib/api.server";

/** Import models from CSV/JSON. Columns: manufacturerId, kitNumber, name,
 * scale, category, difficulty, partCount, description, barcode. */
export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return methodNotAllowed(["POST"]);
  }
  const { rows, error } = await readUploadedRows(request);
  if (error) {
    return error;
  }

  const result: ImportResult = { imported: 0, skipped: 0, errors: [] };

  for (let i = 0; i < rows.length; i++) {
    try {
      const row = rows[i];
      if (!row.manufacturerId || !row.kitNumber || !row.name) {
        result.errors.push({
          row: i + 1,
          error: "Missing required fields: manufacturerId, kitNumber, name",
        });
        result.skipped++;
        continue;
      }
      if (row.sourceUrl && !isHttpUrl(row.sourceUrl)) {
        result.errors.push({ row: i + 1, error: "sourceUrl must be a valid http(s) URL" });
        result.skipped++;
        continue;
      }
      if (row.imageUrl && !isHttpUrl(row.imageUrl)) {
        result.errors.push({ row: i + 1, error: "imageUrl must be a valid http(s) URL" });
        result.skipped++;
        continue;
      }
      if (row.instructionUrl && !isHttpUrl(row.instructionUrl)) {
        result.errors.push({ row: i + 1, error: "instructionUrl must be a valid http(s) URL" });
        result.skipped++;
        continue;
      }

      const mfrId = Number(row.manufacturerId);
      if (findDuplicateModel(mfrId, String(row.kitNumber))) {
        result.skipped++;
        continue;
      }

      // oxlint-disable-next-line no-await-in-loop
      await db.insert(models).values({
        manufacturerId: mfrId,
        kitNumber: row.kitNumber,
        name: row.name,
        scale: row.scale || undefined,
        category: row.category || undefined,
        difficulty: row.difficulty || undefined,
        partCount: row.partCount ? Number(row.partCount) : undefined,
        description: row.description || undefined,
        source: row.source || "imported",
        sourceUrl: row.sourceUrl || undefined,
        imageUrl: row.imageUrl || undefined,
        instructionUrl: row.instructionUrl || undefined,
        // Silently dropped rather than rejecting the row: a mangled barcode
        // (Excel loves turning EANs into 4.95E+12) shouldn't block the kit.
        barcode: /^(?:\d{8}|\d{12,14})$/.test(row.barcode ?? "") ? row.barcode : undefined,
        importedAt: new Date().toISOString(),
      });
      result.imported++;
    } catch (e: any) {
      result.errors.push({ row: i + 1, error: e.message });
    }
  }

  return Response.json(result);
}

/** No GET here — without a loader React Router would answer a GET with a
 * 400, which reads as a bad request rather than the wrong method. */
export function loader() {
  return methodNotAllowed(["POST"]);
}
