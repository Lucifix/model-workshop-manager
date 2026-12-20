import { buildOpenApiDocument } from "../lib/openapi.server";
import { methodNotAllowed } from "../lib/api.server";

// Built once per process: it only depends on code, not on data.
let document: ReturnType<typeof buildOpenApiDocument> | undefined;

/** The OpenAPI document for this running version. Behind the same login or
 * token as the data it describes (it's in the api.data.ts layout); the
 * committed copy at docs/openapi.json is the one to read without an app. */
export async function loader() {
  document ??= buildOpenApiDocument();
  return Response.json(document);
}

/** Read-only: any write method gets the same JSON 405 (with Allow) as the
 * rest of the API, instead of React Router's generic error body. */
export function action() {
  return methodNotAllowed(["GET", "HEAD"]);
}
