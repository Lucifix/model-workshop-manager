import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

// client.server.ts reads DATABASE_URL at module scope, so it has to be set
// before the dynamic imports below — same reasoning as credentials.test.ts.
process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), "workshop-sorting-test-")), "test.db");

const UNSORTED = ["Zvezda", "ak Interactive", "Tamiya", "AMMO", "eduard"];
const SORTED = ["ak Interactive", "AMMO", "eduard", "Tamiya", "Zvezda"];

let listManufacturers: typeof import("./api.manufacturers.js").loader;
let listPaints: typeof import("./api.paints.js").loader;
let listTags: typeof import("./api.tags.js").loader;
let listSupplies: typeof import("./api.supplies.js").loader;
let listFieldOptions: typeof import("./api.models.field-options.js").loader;

beforeAll(async () => {
  const { runMigrations } = await import("../db/migrate.server.js");
  runMigrations();
  const { db } = await import("../db/client.server.js");
  const schema = await import("../db/schema.js");
  ({ loader: listManufacturers } = await import("./api.manufacturers.js"));
  ({ loader: listPaints } = await import("./api.paints.js"));
  ({ loader: listTags } = await import("./api.tags.js"));
  ({ loader: listSupplies } = await import("./api.supplies.js"));
  ({ loader: listFieldOptions } = await import("./api.models.field-options.js"));

  const [manufacturer] = await db
    .insert(schema.manufacturers)
    .values(UNSORTED.map((name) => ({ name, slug: name })))
    .returning();
  const manufacturerId = manufacturer!.id;
  await db
    .insert(schema.paints)
    .values(UNSORTED.map((name) => ({ manufacturerId, productCode: name, name, type: "Acrylic" })));
  await db.insert(schema.tags).values(UNSORTED.map((name) => ({ name })));
  await db.insert(schema.supplies).values(UNSORTED.map((name) => ({ name })));
  await db.insert(schema.models).values(
    [...UNSORTED, "ammo"].map((category) => ({
      manufacturerId,
      kitNumber: category,
      name: category,
      category,
    })),
  );
});

function get(path: string) {
  return { request: new Request(`http://localhost/api${path}`) };
}

async function names(response: Response): Promise<string[]> {
  return ((await response.json()) as { name: string }[]).map((row) => row.name);
}

describe("lists sort by name, ignoring case", () => {
  it("manufacturers", async () => {
    expect(await names(await listManufacturers())).toEqual(SORTED);
  });

  it("tags", async () => {
    expect(await names(await listTags())).toEqual(SORTED);
  });

  it("supplies", async () => {
    expect(await names(await listSupplies(get("/supplies")))).toEqual(SORTED);
  });

  it("paints, across pages", async () => {
    const pages = await Promise.all(
      [0, 2, 4].map(async (offset) => {
        const res = await listPaints(get(`/paints?limit=2&offset=${offset}`));
        return (await res.json()) as { rows: { paint: { name: string } }[] };
      }),
    );
    const seen = pages.flatMap((page) => page.rows.map((row) => row.paint.name));
    expect(seen).toEqual(SORTED);
  });

  it("model field options, capitalized spelling first", async () => {
    const { categories } = (await (await listFieldOptions()).json()) as { categories: string[] };
    expect(categories).toEqual(["ak Interactive", "AMMO", "ammo", "eduard", "Tamiya", "Zvezda"]);
  });
});
