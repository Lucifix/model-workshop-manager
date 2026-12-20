import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

// client.server.ts reads DATABASE_URL at module scope, so it has to be set
// before the dynamic imports below — same reasoning as credentials.test.ts.
process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), "workshop-owned-test-")), "test.db");

let db: typeof import("../db/client.server.js").db;
let schema: typeof import("../db/schema.js");
let action: typeof import("./api.inventory.models.$id.js").action;

beforeAll(async () => {
  const { runMigrations } = await import("../db/migrate.server.js");
  runMigrations();
  ({ db } = await import("../db/client.server.js"));
  schema = await import("../db/schema.js");
  ({ action } = await import("./api.inventory.models.$id.js"));
});

let modelId: number;
let ownedId: number;

beforeEach(async () => {
  db.delete(schema.ownedModels).run();
  db.delete(schema.models).run();
  db.delete(schema.manufacturers).run();
  const [mfr] = await db
    .insert(schema.manufacturers)
    .values({ name: "Tamiya", slug: "tamiya" })
    .returning();
  const [model] = await db
    .insert(schema.models)
    .values({ manufacturerId: mfr!.id, kitNumber: "61078", name: "Spitfire" })
    .returning();
  modelId = model!.id;
  const [owned] = await db
    .insert(schema.ownedModels)
    .values({ modelId, quantity: 2, owned: true, purchasePrice: 25 })
    .returning();
  ownedId = owned!.id;
});

function call(method: string, body?: unknown, id = ownedId) {
  return action({
    request: new Request(`http://localhost/api/inventory/models/${id}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    params: { id: String(id) },
  });
}

describe("owned model entry", () => {
  it("updates only the fields sent and keeps the same id", async () => {
    const res = await call("PATCH", { condition: "built", notes: "Finished" });

    expect(res.status).toBe(200);
    const row = await res.json();
    expect(row).toMatchObject({
      id: ownedId,
      condition: "built",
      notes: "Finished",
      // Not reset to the create-time defaults (owned: true, quantity: 1).
      quantity: 2,
      owned: true,
      purchasePrice: 25,
    });
  });

  it("returns 404 for an entry that doesn't exist", async () => {
    const res = await call("PATCH", { notes: "x" }, ownedId + 1000);
    expect(res.status).toBe(404);
  });

  it("returns 400 when modelId points to a model that doesn't exist", async () => {
    const res = await call("PATCH", { modelId: modelId + 1000 });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "model_not_found" });
  });

  it("rejects an invalid body", async () => {
    await expect(call("PATCH", { quantity: 0 })).rejects.toMatchObject({ status: 400 });
  });

  it("still deletes on DELETE", async () => {
    const res = await call("DELETE");
    expect(res.status).toBe(204);
    expect(db.select().from(schema.ownedModels).all()).toHaveLength(0);
  });

  it("refuses other methods instead of deleting", async () => {
    const res = await call("POST", { notes: "x" });
    expect(res.status).toBe(405);
    expect(db.select().from(schema.ownedModels).all()).toHaveLength(1);
  });
});
