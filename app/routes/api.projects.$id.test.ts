import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// client.server.ts and upload.server.ts read DATABASE_URL / UPLOAD_DIR at
// module scope, so both have to be set before the dynamic imports below.
const tempDir = mkdtempSync(join(tmpdir(), "workshop-project-delete-test-"));
const uploadDir = join(tempDir, "uploads");
process.env.DATABASE_URL = join(tempDir, "test.db");
process.env.UPLOAD_DIR = uploadDir;

let db: typeof import("../db/client.server.js").db;
let schema: typeof import("../db/schema.js");
let action: typeof import("./api.projects.$id.js").action;

let modelId: number;

beforeAll(async () => {
  const { runMigrations } = await import("../db/migrate.server.js");
  runMigrations();

  ({ db } = await import("../db/client.server.js"));
  schema = await import("../db/schema.js");
  ({ action } = await import("./api.projects.$id.js"));
});

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

beforeEach(async () => {
  db.delete(schema.projects).run();
  db.delete(schema.models).run();
  db.delete(schema.manufacturers).run();
  const [mfr] = await db
    .insert(schema.manufacturers)
    .values({ name: "Tamiya", slug: "tamiya" })
    .returning();
  if (!mfr) {
    throw new Error("insert failed");
  }
  const [model] = await db
    .insert(schema.models)
    .values({ manufacturerId: mfr.id, kitNumber: "35001", name: "Tank" })
    .returning();
  if (!model) {
    throw new Error("insert failed");
  }
  modelId = model.id;
});

async function insertProject() {
  const [project] = await db
    .insert(schema.projects)
    .values({ modelId, name: "Tank build" })
    .returning();
  if (!project) {
    throw new Error("insert failed");
  }
  return project;
}

function call(method: string, id: number, body?: unknown) {
  const request = new Request(`http://localhost/api/projects/${id}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return action({ request, params: { id: String(id) } });
}

describe("DELETE /api/projects/:id", () => {
  it("deletes the build with its log, photos and their files, and frees the model", async () => {
    const project = await insertProject();
    await db
      .insert(schema.buildLogEntries)
      .values({ projectId: project.id, title: "Primed" })
      .run();
    const photoDir = join(uploadDir, "projects", String(project.id));
    mkdirSync(photoDir, { recursive: true });
    writeFileSync(join(photoDir, "1-a.png"), "fake");
    await db
      .insert(schema.projectPhotos)
      .values({ projectId: project.id, filename: join("projects", String(project.id), "1-a.png") })
      .run();

    const res = await call("DELETE", project.id);

    expect(res.status).toBe(204);
    expect(db.select().from(schema.projects).all()).toHaveLength(0);
    expect(db.select().from(schema.buildLogEntries).all()).toHaveLength(0);
    expect(db.select().from(schema.projectPhotos).all()).toHaveLength(0);
    await expect.poll(() => existsSync(photoDir)).toBe(false);
    // The model was blocked by the build's foreign key before; it can go now.
    expect(() => db.delete(schema.models).run()).not.toThrow();
  });

  it("returns 404 for an unknown build", async () => {
    const res = await call("DELETE", 999_999);

    expect(res.status).toBe(404);
  });
});

describe("other methods on /api/projects/:id", () => {
  it("PATCH still updates", async () => {
    const project = await insertProject();

    const res = await call("PATCH", project.id, { progressPercent: 40 });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      id: project.id,
      progressPercent: 40,
      status: "Planned",
    });
  });

  it("other methods return 405 and change nothing", async () => {
    const project = await insertProject();

    const res = await call("POST", project.id, { name: "Renamed" });

    expect(res.status).toBe(405);
    expect(db.select().from(schema.projects).all()[0]?.name).toBe("Tank build");
  });
});
