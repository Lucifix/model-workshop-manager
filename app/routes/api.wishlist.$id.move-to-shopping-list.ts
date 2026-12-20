import { eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { wishlistItems, shoppingListItems } from "../db/schema";
import { notFound, idParam, methodNotAllowed } from "../lib/api.server";

export async function action({ request, params }: { request: Request; params: { id: string } }) {
  if (request.method !== "POST") {
    return methodNotAllowed(["POST"]);
  }
  const id = idParam(params);
  const item = db.select().from(wishlistItems).where(eq(wishlistItems.id, id)).get();
  if (!item) {
    return notFound();
  }

  const [row] = await db
    .insert(shoppingListItems)
    .values({ paintId: item.paintId, description: item.description, priority: item.priority })
    .returning();
  await db.delete(wishlistItems).where(eq(wishlistItems.id, id));
  return Response.json(row, { status: 201 });
}

/** No GET here — without a loader React Router would answer a GET with a
 * 400, which reads as a bad request rather than the wrong method. */
export function loader() {
  return methodNotAllowed(["POST"]);
}
