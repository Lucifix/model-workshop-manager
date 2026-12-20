import { revokeApiToken } from "../lib/apiTokens.server";
import { idParam, methodNotAllowed, noContent, notFound } from "../lib/api.server";

export async function action({ request, params }: { request: Request; params: { id: string } }) {
  if (request.method !== "DELETE") {
    return methodNotAllowed();
  }
  const id = idParam(params);
  return revokeApiToken(id) ? noContent() : notFound();
}
