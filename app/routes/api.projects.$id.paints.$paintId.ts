import { and, eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { projectPaints } from "../db/schema";
import { noContent, idParam, methodNotAllowed } from "../lib/api.server";

export async function action({
  request,
  params,
}: {
  request: Request;
  params: { id: string; paintId: string };
}) {
  if (request.method !== "DELETE") {
    return methodNotAllowed(["DELETE"]);
  }
  const id = idParam(params);
  const paintId = idParam(params, "paintId");
  await db
    .delete(projectPaints)
    .where(and(eq(projectPaints.projectId, id), eq(projectPaints.paintId, paintId)));
  return noContent();
}

/** No GET here — without a loader React Router would answer a GET with a
 * 400, which reads as a bad request rather than the wrong method. */
export function loader() {
  return methodNotAllowed(["DELETE"]);
}
