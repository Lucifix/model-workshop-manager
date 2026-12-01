import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// client.server.ts and upload.server.ts read DATABASE_URL / UPLOAD_DIR at
// module scope, so both have to be set before the dynamic imports below.
const tempDir = mkdtempSync(join(tmpdir(), "workshop-photo-caption-test-"));
process.env.DATABASE_URL = join(tempDir, "test.db");
process.env.UPLOAD_DIR = join(tempDir, "uploads");

let db: typeof import("../db/client.server.js").db;
let schema: typeof import("../db/schema.js");
let uploadAction: typeof import("./api.projects.$id.photos.js").action;
let photoAction: typeof import("./api.projects.$id.photos.$photoId.js").action;

let projectId: number;
let otherProjectId: number;

beforeAll(async () => {
  const { runMigrations } = await import("../db/migrate.server.js");
  runMigrations();

  ({ db } = await import("../db/client.server.js"));
  schema = await import("../db/schema.js");
  ({ action: uploadAction } = await import("./api.projects.$id.photos.js"));
  ({ action: photoAction } = await import("./api.projects.$id.photos.$photoId.js"));
});

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

beforeEach(async () => {
  db.delete(schema.projectPhotos).run();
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
  const [project, other] = await db
    .insert(schema.projects)
    .values([
      { modelId: model.id, name: "Tank build" },
      { modelId: model.id, name: "Other build" },
    ])
    .returning();
  if (!project || !other) {
    throw new Error("insert failed");
  }
  projectId = project.id;
  otherProjectId = other.id;
});

function upload(caption?: string) {
  const formData = new FormData();
  formData.append("file", new File(["fake-png-bytes"], "wip.png", { type: "image/png" }));
  if (caption !== undefined) {
    formData.append("caption", caption);
  }
  const request = new Request(`http://localhost/api/projects/${projectId}/photos`, {
    method: "POST",
    body: formData,
  });
  return uploadAction({ request, params: { id: String(projectId) } });
}

function patch(id: number, photoId: number, body: unknown) {
  const request = new Request(`http://localhost/api/projects/${id}/photos/${photoId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return photoAction({ request, params: { id: String(id), photoId: String(photoId) } });
}

describe("POST /api/projects/:id/photos", () => {
  it("stores the caption sent with the file", async () => {
    const res = await upload("  Base coat done  ");

    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ projectId, caption: "Base coat done" });
  });

  it("leaves the caption empty when none is sent", async () => {
    const res = await upload();

    expect((await res.json()).caption).toBeNull();
  });
});

describe("PATCH /api/projects/:id/photos/:photoId", () => {
  it("sets, then clears, a caption", async () => {
    const photo = await (await upload()).json();

    const set = await patch(projectId, photo.id, { caption: "Highlights" });
    expect(set.status).toBe(200);
    expect((await set.json()).caption).toBe("Highlights");

    const cleared = await patch(projectId, photo.id, { caption: null });
    expect((await cleared.json()).caption).toBeNull();
  });

  it("returns 404 for a photo of another project", async () => {
    const photo = await (await upload()).json();

    const res = await patch(otherProjectId, photo.id, { caption: "Nope" });

    expect(res.status).toBe(404);
  });

  it("rejects a body without a caption", async () => {
    const photo = await (await upload()).json();

    await expect(patch(projectId, photo.id, {})).rejects.toMatchObject({ status: 400 });
  });
});

describe("other methods on /api/projects/:id/photos/:photoId", () => {
  it("DELETE still removes the photo", async () => {
    const photo = await (await upload()).json();
    const request = new Request(`http://localhost/api/projects/${projectId}/photos/${photo.id}`, {
      method: "DELETE",
    });

    const res = await photoAction({
      request,
      params: { id: String(projectId), photoId: String(photo.id) },
    });

    expect(res.status).toBe(204);
    expect(db.select().from(schema.projectPhotos).all()).toHaveLength(0);
  });

  it("other methods no longer delete", async () => {
    const photo = await (await upload()).json();
    const request = new Request(`http://localhost/api/projects/${projectId}/photos/${photo.id}`, {
      method: "POST",
    });

    const res = await photoAction({
      request,
      params: { id: String(projectId), photoId: String(photo.id) },
    });

    expect(res.status).toBe(405);
    expect(db.select().from(schema.projectPhotos).all()).toHaveLength(1);
  });
});
