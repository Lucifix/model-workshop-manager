import { db } from "../db/client.server";
import { manufacturers } from "../db/schema";
import { methodNotAllowed } from "../lib/api.server";

export async function loader() {
  return Response.json(db.select().from(manufacturers).all());
}

/** Read-only: any write method gets the same JSON 405 (with Allow) as the
 * rest of the API, instead of React Router's generic error body. */
export function action() {
  return methodNotAllowed(["GET", "HEAD"]);
}
