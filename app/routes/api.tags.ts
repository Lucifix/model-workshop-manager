import { eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { tags } from "../db/schema";
import { tagCreateSchema } from "../lib/schemas";
import { parseBody, readJson } from "../lib/validate.server";
import { methodNotAllowed } from "../lib/api.server";
import { ignoringCase } from "../lib/sorting.server";

export async function loader() {
  return Response.json(db.select().from(tags).orderBy(ignoringCase(tags.name)).all());
}

export async function action({ request }: { request: Request }) {
  if (request.method !== "POST") {
    return methodNotAllowed(["GET", "HEAD", "POST"]);
  }
  const body = parseBody(tagCreateSchema, await readJson(request));
  const name = body.name.trim();
  const existing = db.select().from(tags).where(eq(tags.name, name)).get();
  if (existing) {
    return Response.json(existing);
  }
  const [row] = await db.insert(tags).values({ name }).returning();
  return Response.json(row, { status: 201 });
}
