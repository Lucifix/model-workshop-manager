import { eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { shoppingListItems } from "../db/schema";
import { notFound, idParam, methodNotAllowed } from "../lib/api.server";

export async function action({ request, params }: { request: Request; params: { id: string } }) {
  if (request.method !== "PATCH") {
    return methodNotAllowed(["PATCH"]);
  }
  const id = idParam(params);
  const [row] = await db
    .update(shoppingListItems)
    .set({ purchased: true, purchasedAt: new Date().toISOString() })
    .where(eq(shoppingListItems.id, id))
    .returning();
  if (!row) {
    return notFound();
  }
  return Response.json(row);
}

/** No GET here — without a loader React Router would answer a GET with a
 * 400, which reads as a bad request rather than the wrong method. */
export function loader() {
  return methodNotAllowed(["PATCH"]);
}
