import { eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { wishlistItems, paints } from "../db/schema";
import { wishlistCreateSchema } from "../lib/schemas";
import { parseBody, readJson } from "../lib/validate.server";
import { methodNotAllowed } from "../lib/api.server";
import { requireReference } from "../lib/references.server";

export async function loader() {
  return Response.json(
    db
      .select({ item: wishlistItems, paint: paints })
      .from(wishlistItems)
      .leftJoin(paints, eq(wishlistItems.paintId, paints.id))
      .all(),
  );
}

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return methodNotAllowed(["GET", "HEAD", "POST"]);
  }
  const body = parseBody(wishlistCreateSchema, await readJson(request));
  requireReference(paints, body.paintId, "paint_not_found");
  const [row] = await db.insert(wishlistItems).values(body).returning();
  return Response.json(row, { status: 201 });
}
