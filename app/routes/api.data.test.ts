import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

// Both read at module scope by the imports below — same reasoning as session.test.ts.
process.env.SESSION_SECRET = "test-secret-for-session-signing";
process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), "workshop-data-auth-test-")), "test.db");

const PASSWORD_CHANGED_AT = "2026-01-01T00:00:00.000Z";

let db: typeof import("../db/client.server.js").db;
let schema: typeof import("../db/schema.js");
let tokens: typeof import("../lib/apiTokens.server.js");
let sessionStorage: typeof import("../lib/session.server.js").sessionStorage;
let dataMiddleware: (typeof import("./api.data.js").middleware)[number];
let protectedMiddleware: (typeof import("./api.protected.js").middleware)[number];

beforeAll(async () => {
  const { runMigrations } = await import("../db/migrate.server.js");
  runMigrations();
  ({ db } = await import("../db/client.server.js"));
  schema = await import("../db/schema.js");
  db.insert(schema.authCredential)
    .values({
      username: "alice",
      passwordHash: "scrypt:unused:unused",
      passwordChangedAt: PASSWORD_CHANGED_AT,
    })
    .run();
  tokens = await import("../lib/apiTokens.server.js");
  ({ sessionStorage } = await import("../lib/session.server.js"));
  dataMiddleware = (await import("./api.data.js")).middleware[0]!;
  protectedMiddleware = (await import("./api.protected.js")).middleware[0]!;
});

beforeEach(() => {
  db.delete(schema.apiTokens).run();
});

async function sessionCookie() {
  const session = await sessionStorage.getSession();
  session.set("authenticated", true);
  session.set("username", "alice");
  session.set("expiresAt", Date.now() + 60_000);
  session.set("passwordChangedAt", PASSWORD_CHANGED_AT);
  return (await sessionStorage.commitSession(session)).split(";")[0]!;
}

/** Runs a layout's middleware the way React Router would and reports the
 * outcome: "allowed" if it let the request through, else the thrown Response. */
async function run(
  middleware: typeof dataMiddleware,
  init: { method?: string; url?: string; headers?: Record<string, string> } = {},
): Promise<"allowed" | Response> {
  const request = new Request(init.url ?? "http://localhost/api/models", {
    method: init.method ?? "GET",
    headers: init.headers,
  });
  try {
    await middleware(
      { request, params: {}, context: {} as never, unstable_pattern: "" } as never,
      (() => Promise.resolve(new Response())) as never,
    );
    return "allowed";
  } catch (thrown) {
    if (thrown instanceof Response) {
      return thrown;
    }
    throw thrown;
  }
}

function bearer(token: string) {
  return { Authorization: `Bearer ${token}` };
}

describe("data API access (api.data.ts)", () => {
  it("rejects a request with neither a session nor a token", async () => {
    const result = await run(dataMiddleware);
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(401);
  });

  it("still lets the browser session in, for reads and writes", async () => {
    const Cookie = await sessionCookie();
    expect(await run(dataMiddleware, { headers: { Cookie } })).toBe("allowed");
    expect(await run(dataMiddleware, { method: "POST", headers: { Cookie } })).toBe("allowed");
  });

  it("lets a read-only token read but not write", async () => {
    const { token } = tokens.createApiToken({ name: "r", access: "read", expiresInDays: null });

    expect(await run(dataMiddleware, { headers: bearer(token) })).toBe("allowed");
    expect(await run(dataMiddleware, { method: "HEAD", headers: bearer(token) })).toBe("allowed");

    const results = (await Promise.all(
      ["POST", "PATCH", "PUT", "DELETE"].map((method) =>
        run(dataMiddleware, { method, headers: bearer(token) }),
      ),
    )) as Response[];
    for (const result of results) {
      expect(result.status).toBe(403);
      expect(result.headers.get("WWW-Authenticate")).toBe('Bearer error="insufficient_scope"');
    }
  });

  it("lets a read-write token write", async () => {
    const { token } = tokens.createApiToken({ name: "w", access: "write", expiresInDays: null });
    expect(await run(dataMiddleware, { method: "DELETE", headers: bearer(token) })).toBe("allowed");
  });

  it("rejects a bad token even when a valid session cookie comes with it", async () => {
    const Cookie = await sessionCookie();
    const result = (await run(dataMiddleware, {
      headers: { Cookie, Authorization: `Bearer mwm_${"x".repeat(43)}` },
    })) as Response;
    expect(result.status).toBe(401);
    expect(result.headers.get("WWW-Authenticate")).toBe('Bearer error="invalid_token"');
  });

  // A reverse proxy with its own login forwards its credentials on every
  // browser request; that must not lock the app's own pages out.
  it.each([
    ["HTTP Basic auth", "Basic dXNlcjpwYXNzd29yZA=="],
    ["another system's bearer token", "Bearer eyJhbGciOiJSUzI1NiJ9.e30.sig"],
  ])("ignores a proxy's %s and uses the session cookie", async (_label, Authorization) => {
    const Cookie = await sessionCookie();
    expect(await run(dataMiddleware, { method: "POST", headers: { Cookie, Authorization } })).toBe(
      "allowed",
    );

    const withoutCookie = (await run(dataMiddleware, { headers: { Authorization } })) as Response;
    expect(withoutCookie.status).toBe(401);
    expect(await withoutCookie.json()).toEqual({ error: "unauthenticated" });
  });

  it("rejects a revoked token", async () => {
    const { token, row } = tokens.createApiToken({
      name: "x",
      access: "write",
      expiresInDays: null,
    });
    tokens.revokeApiToken(row.id);
    expect(((await run(dataMiddleware, { headers: bearer(token) })) as Response).status).toBe(401);
  });

  it("ignores a token passed in the URL", async () => {
    const { token } = tokens.createApiToken({ name: "x", access: "write", expiresInDays: null });
    const results = await Promise.all(
      ["token", "access_token", "api_key"].map((param) =>
        run(dataMiddleware, { url: `http://localhost/api/models?${param}=${token}` }),
      ),
    );
    expect(results.map((r) => (r as Response).status)).toEqual([401, 401, 401]);
  });
});

describe("login-only API access (api.protected.ts)", () => {
  it("never accepts a token, even a read-write one", async () => {
    const { token } = tokens.createApiToken({ name: "w", access: "write", expiresInDays: null });
    const results = await Promise.all(
      ["GET", "POST"].map((method) =>
        run(protectedMiddleware, {
          method,
          url: "http://localhost/api/auth/tokens",
          headers: bearer(token),
        }),
      ),
    );
    expect(results.map((r) => (r as Response).status)).toEqual([401, 401]);
  });

  it("still lets the browser session in", async () => {
    expect(await run(protectedMiddleware, { headers: { Cookie: await sessionCookie() } })).toBe(
      "allowed",
    );
  });
});
