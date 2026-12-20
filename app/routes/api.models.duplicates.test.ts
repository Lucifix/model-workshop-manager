import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

// client.server.ts reads DATABASE_URL at module scope, so it has to be set
// before the dynamic imports below — same reasoning as credentials.test.ts.
process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), "workshop-dupes-test-")), "test.db");

let db: typeof import("../db/client.server.js").db;
let schema: typeof import("../db/schema.js");
let createModel: typeof import("./api.models.js").action;
let updateModel: typeof import("./api.models.$id.js").action;
let importModels: typeof import("./api.import.models.js").action;

beforeAll(async () => {
  const { runMigrations } = await import("../db/migrate.server.js");
  runMigrations();
  ({ db } = await import("../db/client.server.js"));
  schema = await import("../db/schema.js");
  ({ action: createModel } = await import("./api.models.js"));
  ({ action: updateModel } = await import("./api.models.$id.js"));
  ({ action: importModels } = await import("./api.import.models.js"));
});

let tamiyaId: number;
let airfixId: number;
let spitfireId: number;

beforeEach(async () => {
  db.delete(schema.models).run();
  db.delete(schema.manufacturers).run();
  const [tamiya, airfix] = await db
    .insert(schema.manufacturers)
    .values([
      { name: "Tamiya", slug: "tamiya" },
      { name: "Airfix", slug: "airfix" },
    ])
    .returning();
  tamiyaId = tamiya!.id;
  airfixId = airfix!.id;
  const [spitfire] = await db
    .insert(schema.models)
    .values({ manufacturerId: tamiyaId, kitNumber: "MM-61078", name: "Spitfire" })
    .returning();
  spitfireId = spitfire!.id;
});

function jsonRequest(method: string, body: unknown) {
  return new Request("http://localhost/api/models", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("creating a model", () => {
  it("refuses a kit already in the catalog, ignoring case and spaces", async () => {
    const res = await createModel({
      request: jsonRequest("POST", {
        manufacturerId: tamiyaId,
        kitNumber: " mm-61078 ",
        name: "Spitfire again",
      }),
    });

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      error: "duplicate_model",
      existingModelId: spitfireId,
    });
    expect(db.select().from(schema.models).all()).toHaveLength(1);
  });

  it("allows the same kit number from a different manufacturer", async () => {
    const res = await createModel({
      request: jsonRequest("POST", { manufacturerId: airfixId, kitNumber: "MM-61078", name: "X" }),
    });
    expect(res.status).toBe(201);
  });
});

describe("editing a model", () => {
  let otherId: number;

  beforeEach(async () => {
    const [other] = await db
      .insert(schema.models)
      .values({ manufacturerId: tamiyaId, kitNumber: "35001", name: "Tiger I" })
      .returning();
    otherId = other!.id;
  });

  function patch(id: number, body: unknown) {
    return updateModel({ request: jsonRequest("PATCH", body), params: { id: String(id) } });
  }

  it("refuses changing the kit number to one already in use", async () => {
    const res = await patch(otherId, { kitNumber: "MM-61078" });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ existingModelId: spitfireId });
  });

  it("refuses moving a kit to a manufacturer that already has that kit number", async () => {
    await db
      .insert(schema.models)
      .values({ manufacturerId: airfixId, kitNumber: "35001", name: "Airfix Tiger" });
    const res = await patch(otherId, { manufacturerId: airfixId });
    expect(res.status).toBe(409);
  });

  it("lets a model keep its own kit number", async () => {
    const res = await patch(spitfireId, { kitNumber: "mm-61078", name: "Spitfire Mk.I" });
    expect(res.status).toBe(200);
  });

  it("returns 404 for a model that doesn't exist", async () => {
    const res = await patch(otherId + 1000, { kitNumber: "1" });
    expect(res.status).toBe(404);
  });
});

describe("importing models", () => {
  it("skips kits already in the catalog and repeats within the same file", async () => {
    const rows = [
      { manufacturerId: tamiyaId, kitNumber: "mm-61078", name: "Spitfire" },
      { manufacturerId: tamiyaId, kitNumber: "35100", name: "Panther" },
      { manufacturerId: tamiyaId, kitNumber: "35100", name: "Panther again" },
    ];
    const form = new FormData();
    form.append("file", new File([JSON.stringify(rows)], "models.json"));
    const res = await importModels({
      request: new Request("http://localhost/api/import/models", { method: "POST", body: form }),
    });

    expect(await res.json()).toMatchObject({ imported: 1, skipped: 2 });
  });
});
