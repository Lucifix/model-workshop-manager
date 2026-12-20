import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

// client.server.ts reads DATABASE_URL at module scope — same reasoning as credentials.test.ts.
process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), "workshop-tokens-route-")), "test.db");

const PASSWORD = "correct horse battery";

let db: typeof import("../db/client.server.js").db;
let schema: typeof import("../db/schema.js");
let tokens: typeof import("../lib/apiTokens.server.js");
let route: typeof import("./api.auth.tokens.js");
let byId: typeof import("./api.auth.tokens.$id.js");

beforeAll(async () => {
  const { runMigrations } = await import("../db/migrate.server.js");
  runMigrations();
  ({ db } = await import("../db/client.server.js"));
  schema = await import("../db/schema.js");
  const { hashPassword } = await import("../lib/passwordHash.server.js");
  db.insert(schema.authCredential)
    .values({ username: "alice", passwordHash: await hashPassword(PASSWORD) })
    .run();
  tokens = await import("../lib/apiTokens.server.js");
  route = await import("./api.auth.tokens.js");
  byId = await import("./api.auth.tokens.$id.js");
});

beforeEach(() => {
  db.delete(schema.apiTokens).run();
});

function post(body: unknown) {
  return route.action({
    request: new Request("http://localhost/api/auth/tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
}

const valid = { name: "MCP server", access: "read", expiresInDays: 90, currentPassword: PASSWORD };

describe("creating a token", () => {
  it("returns the token once, uncached, and stores a working one", async () => {
    const res = await post(valid);

    expect(res.status).toBe(201);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({ name: "MCP server", access: "read" });
    expect(body).not.toHaveProperty("tokenHash");
    expect(tokens.authenticateBearer(`Bearer ${body.token}`)?.id).toBe(body.id);
  });

  it("refuses a wrong password and creates nothing", async () => {
    const res = await post({ ...valid, currentPassword: "wrong" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_current_password" });
    expect(db.select().from(schema.apiTokens).all()).toHaveLength(0);
  });

  it.each([
    ["no password", { currentPassword: undefined }],
    ["a blank name", { name: "   " }],
    ["an unknown access level", { access: "admin" }],
    ["an expiry outside the choices", { expiresInDays: 10_000 }],
  ])("rejects %s", async (_label, change) => {
    await expect(post({ ...valid, ...change })).rejects.toMatchObject({ status: 400 });
    expect(db.select().from(schema.apiTokens).all()).toHaveLength(0);
  });

  it("refuses methods other than POST", async () => {
    const res = await route.action({
      request: new Request("http://localhost/api/auth/tokens", { method: "PUT" }),
    });
    expect(res.status).toBe(405);
  });
});

describe("listing tokens", () => {
  it("shows what's needed to tell tokens apart, never the hash or the token", async () => {
    const { token } = tokens.createApiToken({ name: "a", access: "write", expiresInDays: null });
    const list = await (await route.loader()).json();

    expect(list).toHaveLength(1);
    expect(Object.keys(list[0]).toSorted()).toEqual(
      ["access", "createdAt", "expiresAt", "id", "lastFour", "lastUsedAt", "name"].toSorted(),
    );
    expect(JSON.stringify(list)).not.toContain(token.slice(4, -4));
  });
});

describe("revoking a token", () => {
  function del(id: number, method = "DELETE") {
    return byId.action({
      request: new Request(`http://localhost/api/auth/tokens/${id}`, { method }),
      params: { id: String(id) },
    });
  }

  it("deletes it so it stops working", async () => {
    const { token, row } = tokens.createApiToken({ name: "a", access: "read", expiresInDays: 30 });
    expect((await del(row.id)).status).toBe(204);
    expect(tokens.authenticateBearer(`Bearer ${token}`)).toBeNull();
    expect((await del(row.id)).status).toBe(404);
  });

  it("refuses methods other than DELETE", async () => {
    const { row } = tokens.createApiToken({ name: "a", access: "read", expiresInDays: 30 });
    expect((await del(row.id, "POST")).status).toBe(405);
    expect(db.select().from(schema.apiTokens).all()).toHaveLength(1);
  });
});
