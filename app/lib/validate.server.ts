import type { ZodSchema } from "zod";

export class ValidationError extends Response {
  constructor(details: unknown) {
    super(JSON.stringify({ error: "validation_error", details }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
}

/** Throws a 400 Response on failure so route actions can call this and let
 * React Router's error handling propagate it, mirroring the old parseBody(). */
export function parseBody<T>(schema: ZodSchema<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ValidationError(result.error.flatten());
  }
  return result.data;
}

/** The request body as JSON, or a 400 if it isn't valid JSON — without
 * this, a malformed body surfaces as an unhandled SyntaxError and a 500,
 * which tells the caller it was the server's fault. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw Response.json({ error: "invalid_json" }, { status: 400 });
  }
}

/** Parses a URL's query string against a schema, with the same 400 shape
 * as a bad body. Empty values count as absent (`?q=` is no filter), and a
 * repeated key keeps its first value. */
export function parseQuery<T>(schema: ZodSchema<T>, request: Request): T {
  const params: Record<string, string> = {};
  for (const [key, value] of new URL(request.url).searchParams) {
    if (value !== "") {
      params[key] ??= value;
    }
  }
  return parseBody(schema, params);
}
