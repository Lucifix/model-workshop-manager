import { and, eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { buildLogEntries } from "../db/schema";
import { buildLogUpdateSchema } from "../lib/schemas";
import { parseBody, readJson } from "../lib/validate.server";
import { notFound, noContent, methodNotAllowed, idParam } from "../lib/api.server";

export async function action({
  request,
  params,
}: {
  request: Request;
  params: { id: string; entryId: string };
}) {
  const projectId = idParam(params);
  const entryId = idParam(params, "entryId");
  // Scoped to the build in the URL, so /projects/1/log/5 can't touch an
  // entry that belongs to another build.
  const entryInProject = and(
    eq(buildLogEntries.id, entryId),
    eq(buildLogEntries.projectId, projectId),
  );

  if (request.method === "PATCH") {
    const body = parseBody(buildLogUpdateSchema, await readJson(request));
    const [row] = await db.update(buildLogEntries).set(body).where(entryInProject).returning();
    if (!row) {
      return notFound();
    }
    return Response.json(row);
  }

  if (request.method === "DELETE") {
    const [row] = await db.delete(buildLogEntries).where(entryInProject).returning();
    if (!row) {
      return notFound();
    }
    return noContent();
  }

  return methodNotAllowed(["PATCH", "DELETE"]);
}

/** No GET here — without a loader React Router would answer a GET with a
 * 400, which reads as a bad request rather than the wrong method. */
export function loader() {
  return methodNotAllowed(["PATCH", "DELETE"]);
}
