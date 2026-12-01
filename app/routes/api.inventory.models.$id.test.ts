import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

// client.server.ts reads DATABASE_URL at module scope, so it has to be set
// before the dynamic imports below — same reasoning as credentials.test.ts.
process.env.DATABASE_URL = join(
  mkdtempSync(join(tmpdir(), "workshop-owned-model-test-")),
  "test.db",
);

let db: typeof import("../db/client.server.js").db;
let manufacturers: typeof import("../db/schema.js").manufacturers;
let models: typeof import("../db/schema.js").models;
let ownedModels: typeof import("../db/schema.js").ownedModels;
let action: typeof import("./api.inventory.models.$id.js").action;

let modelId: number;
let otherModelId: number;

beforeAll(async () => {
  const { runMigrations } = await import("../db/migrate.server.js");
  runMigrations();

  ({ db } = await import("../db/client.server.js"));
  ({ manufacturers, models, ownedModels } = await import("../db/schema.js"));
  ({ action } = await import("./api.inventory.models.$id.js"));
});

beforeEach(async () => {
  db.delete(ownedModels).run();
  db.delete(models).run();
  db.delete(manufacturers).run();
  const [mfr] = await db
    .insert(manufacturers)
    .values({ name: "Tamiya", slug: "tamiya" })
    .returning();
  if (!mfr) {
    throw new Error("insert failed");
  }
  const [model, other] = await db
    .insert(models)
    .values([
      { manufacturerId: mfr.id, kitNumber: "35001", name: "Tank" },
      { manufacturerId: mfr.id, kitNumber: "35002", name: "Truck" },
    ])
    .returning();
  if (!model || !other) {
    throw new Error("insert failed");
  }
  modelId = model.id;
  otherModelId = other.id;
});

async function insertOwned() {
  const [row] = await db
    .insert(ownedModels)
    .values({
      modelId,
      quantity: 3,
      condition: "unbuilt",
      purchasePrice: 12.5,
      purchaseDate: "2026-10-01",
      notes: "shelf A",
    })
    .returning();
  if (!row) {
    throw new Error("insert failed");
  }
  return row;
}

function call(method: string, id: number | string, body?: unknown) {
  const request = new Request(`http://localhost/api/inventory/models/${id}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return action({ request, params: { id: String(id) } });
}

describe("PATCH /api/inventory/models/:id", () => {
  it("updates only the sent fields and keeps the id", async () => {
    const owned = await insertOwned();

    const res = await call("PATCH", owned.id, { condition: "built", quantity: 2 });
    expect(res.status).toBe(200);
    const row = await res.json();

    expect(row).toMatchObject({
      id: owned.id,
      modelId,
      quantity: 2,
      condition: "built",
      owned: true,
      purchasePrice: 12.5,
      purchaseDate: "2026-10-01",
      notes: "shelf A",
    });
  });

  it("can move the entry to another model", async () => {
    const owned = await insertOwned();

    const res = await call("PATCH", owned.id, { modelId: otherModelId });

    expect(res.status).toBe(200);
    expect((await res.json()).modelId).toBe(otherModelId);
  });

  it("rejects a modelId that doesn't exist", async () => {
    const owned = await insertOwned();

    const res = await call("PATCH", owned.id, { modelId: 999_999 });

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_model_id" });
  });

  it("returns 404 for an unknown entry", async () => {
    const res = await call("PATCH", 999_999, { quantity: 1 });

    expect(res.status).toBe(404);
  });

  it("rejects an invalid body", async () => {
    const owned = await insertOwned();

    await expect(call("PATCH", owned.id, { quantity: 0 })).rejects.toMatchObject({ status: 400 });
  });
});

describe("other methods on /api/inventory/models/:id", () => {
  it("DELETE still removes the entry", async () => {
    const owned = await insertOwned();

    const res = await call("DELETE", owned.id);

    expect(res.status).toBe(204);
    expect(db.select().from(ownedModels).all()).toHaveLength(0);
  });

  it("other methods no longer delete", async () => {
    const owned = await insertOwned();

    const res = await call("POST", owned.id);

    expect(res.status).toBe(405);
    expect(db.select().from(ownedModels).all()).toHaveLength(1);
  });
});
