import { eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { buildLogEntries, projects } from "../db/schema";
import { buildLogCreateSchema } from "../lib/schemas";
import { parseBody, readJson } from "../lib/validate.server";
import { idParam, methodNotAllowed } from "../lib/api.server";
import { requireRow } from "../lib/references.server";

export async function loader({ params }: { params: { id: string } }) {
  const id = idParam(params);
  requireRow(projects, id);
  return Response.json(
    db.select().from(buildLogEntries).where(eq(buildLogEntries.projectId, id)).all(),
  );
}

export async function action({ request, params }: { request: Request; params: { id: string } }) {
  if (request.method !== "POST") {
    return methodNotAllowed(["GET", "HEAD", "POST"]);
  }
  const id = idParam(params);
  requireRow(projects, id);
  const body = parseBody(buildLogCreateSchema, await readJson(request));
  const [row] = await db
    .insert(buildLogEntries)
    .values({ ...body, projectId: id })
    .returning();
  return Response.json(row, { status: 201 });
}
