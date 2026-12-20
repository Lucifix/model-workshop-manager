import { db } from "../db/client.server";
import { authCredential } from "../db/schema";
import { createApiToken, listApiTokens } from "../lib/apiTokens.server";
import { verifyPassword } from "../lib/passwordHash.server";
import { apiTokenCreateSchema } from "../lib/schemas";
import { parseBody, readJson } from "../lib/validate.server";
import { badRequest, methodNotAllowed, notFound } from "../lib/api.server";

export async function loader() {
  return Response.json(listApiTokens());
}

/** Creating a token asks for the current password, like changing it does
 * (see api.auth.credential.ts). A token deliberately survives a password
 * change, so without this check a copied session cookie could be turned
 * into access that outlasts the very password change meant to end it. */
export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return methodNotAllowed();
  }

  const { currentPassword, ...input } = parseBody(apiTokenCreateSchema, await readJson(request));

  const credential = db.select().from(authCredential).get();
  if (!credential) {
    return notFound();
  }
  if (!(await verifyPassword(credential.passwordHash, currentPassword))) {
    return badRequest("invalid_current_password");
  }

  const { token, row } = createApiToken(input);
  return Response.json(
    {
      id: row.id,
      name: row.name,
      lastFour: row.lastFour,
      access: row.access,
      expiresAt: row.expiresAt,
      lastUsedAt: row.lastUsedAt,
      createdAt: row.createdAt,
      // The only time the token itself ever leaves the server.
      token,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
