import { eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { wishlistItems, paints } from "../db/schema";
import { wishlistUpdateSchema } from "../lib/schemas";
import { parseBody, readJson } from "../lib/validate.server";
import { notFound, noContent, idParam, methodNotAllowed } from "../lib/api.server";
import { requireReference } from "../lib/references.server";

export async function action({ request, params }: { request: Request; params: { id: string } }) {
  const id = idParam(params);

  if (request.method === "PATCH") {
    const body = parseBody(wishlistUpdateSchema, await readJson(request));
    requireReference(paints, body.paintId, "paint_not_found");
    const [row] = await db
      .update(wishlistItems)
      .set(body)
      .where(eq(wishlistItems.id, id))
      .returning();
    if (!row) {
      return notFound();
    }
    return Response.json(row);
  }

  if (request.method === "DELETE") {
    await db.delete(wishlistItems).where(eq(wishlistItems.id, id));
    return noContent();
  }

  return methodNotAllowed(["PATCH", "DELETE"]);
}

/** No GET here — without a loader React Router would answer a GET with a
 * 400, which reads as a bad request rather than the wrong method. */
export function loader() {
  return methodNotAllowed(["PATCH", "DELETE"]);
}
