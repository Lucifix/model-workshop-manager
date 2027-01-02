/**
 * Keeps docs/openapi.json honest. Three checks:
 *
 * 1. Every token-reachable route in routes.ts is in the spec, and the other
 *    way round; methods a path doesn't document get 405.
 * 2. Every response the tests below provoke has a status the spec lists for
 *    that endpoint, and its body matches the schema with no extra fields.
 *    Every documented endpoint must be hit with a success at least once.
 * 3. The committed docs/openapi.json is what `npm run openapi` would write.
 *
 * Route modules are called directly, as React Router would after the auth
 * middleware (which api.data.test.ts covers).
 */
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RouteConfigEntry } from "@react-router/dev/routes";
import { matchPath } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";
import type { z } from "zod";

process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), "workshop-openapi-test-")), "test.db");

type Openapi = typeof import("./openapi.server.js");
type Responses = typeof import("./apiResponses.server.js");
type RouteModule = {
  loader?: (args: {
    request: Request;
    params: Record<string, string>;
  }) => Promise<Response> | Response;
  action?: (args: {
    request: Request;
    params: Record<string, string>;
  }) => Promise<Response> | Response;
};

let openapi: Openapi;
let responses: Responses;
let db: typeof import("../db/client.server.js").db;
let schema: typeof import("../db/schema.js");
const modules = new Map<string, RouteModule>();
let dataRoutes: { path: string; file: string }[] = [];

function collectDataRoutes(
  entries: RouteConfigEntry[],
  inData = false,
): { path: string; file: string }[] {
  return entries.flatMap((entry) => {
    const here = inData || entry.file === "routes/api.data.ts";
    const self =
      here && entry.path ? [{ path: entry.path.replace(/^api\//, ""), file: entry.file }] : [];
    return [...self, ...(entry.children ? collectDataRoutes(entry.children, here) : [])];
  });
}

beforeAll(async () => {
  const { runMigrations } = await import("../db/migrate.server.js");
  runMigrations();
  ({ db } = await import("../db/client.server.js"));
  schema = await import("../db/schema.js");
  openapi = await import("./openapi.server.js");
  responses = await import("./apiResponses.server.js");
  const routes = (await import("../routes.js")).default;
  dataRoutes = collectDataRoutes(routes);
  await Promise.all(
    dataRoutes.map(async ({ file }) => {
      modules.set(file, (await import(/* @vite-ignore */ `../${file}`)) as RouteModule);
    }),
  );
});

// --- Calling the API ------------------------------------------------------------

const exercised = new Set<string>();

function resolve(pathname: string) {
  const matches = dataRoutes
    .map((route) => ({
      route,
      match: matchPath({ path: `/${route.path}`, end: true }, `/${pathname}`),
    }))
    .filter((m) => m.match !== null);
  // Like React Router: a static segment beats a :param (models/field-options vs models/:id).
  matches.sort((a, b) => a.route.path.split(":").length - b.route.path.split(":").length);
  const hit = matches[0];
  if (!hit) {
    throw new Error(`no data route matches ${pathname}`);
  }
  return { route: hit.route, params: hit.match!.params as Record<string, string> };
}

async function invoke(
  method: string,
  url: string,
  init: { json?: unknown; rawBody?: string; form?: FormData } = {},
): Promise<{ res: Response; routePath: string }> {
  const { pathname } = new URL(url, "http://localhost/api/");
  const { route, params } = resolve(pathname.replace(/^\/api\//, ""));
  const headers = new Headers();
  let body: BodyInit | undefined;
  if (init.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(init.json);
  } else if (init.rawBody !== undefined) {
    headers.set("Content-Type", "application/json");
    body = init.rawBody;
  } else if (init.form) {
    body = init.form;
  }
  const request = new Request(new URL(url, "http://localhost/api/"), { method, headers, body });
  const mod = modules.get(route.file)!;
  const handler = method === "GET" || method === "HEAD" ? mod.loader : mod.action;
  if (!handler) {
    throw new Error(`${route.file} has no handler for ${method}`);
  }
  try {
    return { res: await handler({ request, params }), routePath: route.path };
  } catch (thrown) {
    if (thrown instanceof Response) {
      return { res: thrown, routePath: route.path };
    }
    throw thrown;
  }
}

function schemaFor(status: number, body: unknown, documented: z.ZodType | undefined) {
  if (status === 400 || documented === responses.errorSchema) {
    return (body as { error?: string }).error === "validation_error"
      ? responses.validationErrorSchema
      : responses.errorSchema;
  }
  return documented;
}

/** Calls the API and checks the response against the spec. */
async function api(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  init: Parameters<typeof invoke>[2] = {},
): Promise<{ status: number; body: any }> {
  const { res, routePath } = await invoke(method, url, init);
  const endpoint = openapi.endpoints.find(
    (e) => e.path === routePath && e.method === method.toLowerCase(),
  );
  const label = `${method} /api/${routePath}`;
  expect(endpoint, `${label} isn't in the spec`).toBeDefined();

  const takesInput =
    /:/.test(routePath) || endpoint!.body !== undefined || endpoint!.query !== undefined;
  const documented = endpoint!.responses[res.status];
  expect(
    documented !== undefined || (res.status === 400 && takesInput),
    `${label} answered ${res.status}, which the spec doesn't list`,
  ).toBe(true);

  if (res.status === 204) {
    expect(await res.text(), `${label} 204 with a body`).toBe("");
    exercised.add(`${endpoint!.method} ${endpoint!.path}`);
    return { status: 204, body: undefined };
  }

  const body = await res.json();
  const check = schemaFor(res.status, body, documented?.schema);
  expect(check, `${label} ${res.status} has a body but the spec gives no schema`).toBeDefined();
  const parsed = check!.safeParse(body);
  expect(
    parsed.success,
    `${label} ${res.status} doesn't match the spec: ${parsed.error?.message}`,
  ).toBe(true);
  // Zod drops keys it doesn't know, so any difference is a field the spec is missing.
  expect(parsed.data, `${label} ${res.status} returns fields the spec doesn't list`).toEqual(body);

  if (res.status < 300) {
    exercised.add(`${endpoint!.method} ${endpoint!.path}`);
  }
  return { status: res.status, body };
}

function upload(name: string, content: string) {
  const form = new FormData();
  form.set("file", new File([content], name));
  return { form };
}

// --- 1. Routes and spec list the same endpoints -------------------------------------

describe("spec coverage", () => {
  it("documents exactly the routes in the token-reachable layout", () => {
    const routePaths = new Set(dataRoutes.map((r) => r.path));
    const specPaths = new Set(openapi.endpoints.map((e) => e.path));
    expect(routePaths.size).toBeGreaterThan(30);
    expect([...specPaths].toSorted()).toEqual([...routePaths].toSorted());
  });

  it("documents each method once", () => {
    const keys = openapi.endpoints.map((e) => `${e.method} ${e.path}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("answers an undocumented method with 405 and an Allow header listing the documented ones", async () => {
    for (const route of dataRoutes) {
      const mod = modules.get(route.file)!;
      // Both handlers always exist, so React Router's own generic 400/405 never shows.
      expect(mod.loader, `${route.file} exports no loader`).toBeDefined();
      expect(mod.action, `${route.file} exports no action`).toBeDefined();
      const documented = openapi.endpoints
        .filter((e) => e.path === route.path)
        .map((e) => e.method);
      const url = route.path.replaceAll(/:[A-Za-z]+/g, "1");
      for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"] as const) {
        if (documented.includes(method.toLowerCase() as never)) {
          continue;
        }
        // oxlint-disable-next-line no-await-in-loop
        const { res } = await invoke(method, url);
        expect(res.status, `${method} /api/${route.path}`).toBe(405);
        const allow = (res.headers.get("Allow") ?? "").split(", ").filter(Boolean);
        const expected = [
          ...(documented.includes("get") ? ["GET", "HEAD"] : []),
          ...documented.filter((m) => m !== "get").map((m) => m.toUpperCase()),
        ];
        expect(allow.toSorted(), `Allow on /api/${route.path}`).toEqual(expected.toSorted());
      }
    }
  });
});

// --- 2. Real responses match the spec ------------------------------------------------

describe("responses match the spec", () => {
  const ids: Record<string, number> = {};

  it("manufacturers", async () => {
    const created = await api("POST", "manufacturers", {
      json: { name: "Tamiya", slug: "tamiya" },
    });
    expect(created.status).toBe(201);
    ids.manufacturer = created.body.id;
    expect((await api("GET", "manufacturers")).body[0].paintCount).toBe(0);
    expect((await api("GET", `manufacturers/${ids.manufacturer}`)).status).toBe(200);
    expect((await api("GET", "manufacturers/9999")).status).toBe(404);
    expect((await api("GET", "manufacturers/abc")).body.error).toBe("invalid_id");
    expect((await api("POST", "manufacturers", { json: { name: "" } })).body.error).toBe(
      "validation_error",
    );
    expect((await api("POST", "manufacturers", { rawBody: "{not json" })).body.error).toBe(
      "invalid_json",
    );
  });

  it("paints", async () => {
    const paint = {
      manufacturerId: ids.manufacturer,
      productCode: "X-1",
      name: "Black",
      type: "Acrylic",
    };
    const created = await api("POST", "paints", { json: { ...paint, colorHex: "#000000" } });
    expect(created.status).toBe(201);
    ids.paint = created.body.id;
    ids.spare = (
      await api("POST", "paints", { json: { ...paint, productCode: "X-2", name: "White" } })
    ).body.id;
    expect(
      (await api("POST", "paints", { json: { ...paint, manufacturerId: 9999 } })).body.error,
    ).toBe("manufacturer_not_found");

    const page = await api("GET", "paints?q=black&limit=1&status=all");
    expect(page.body.rows).toHaveLength(1);
    expect(page.body.hasMore).toBe(false);
    expect((await api("GET", "paints?limit=0")).body.error).toBe("validation_error");
    expect((await api("GET", "paints?status=mine")).body.error).toBe("validation_error");
    expect((await api("GET", "paints?q=&manufacturerId=")).status).toBe(200);

    expect((await api("GET", `paints/${ids.paint}`)).body.manufacturer.id).toBe(ids.manufacturer);
    expect((await api("GET", "paints/9999")).status).toBe(404);
    expect(
      (await api("PATCH", `paints/${ids.paint}`, { json: { finish: "Gloss" } })).body.finish,
    ).toBe("Gloss");
    expect((await api("PATCH", "paints/9999", { json: { finish: "Gloss" } })).status).toBe(404);
  });

  it("models", async () => {
    const kit = {
      manufacturerId: ids.manufacturer,
      kitNumber: "61078",
      name: "Spitfire",
      scale: "1:48",
    };
    const created = await api("POST", "models", { json: { ...kit, tagNames: ["WWII"] } });
    expect(created.status).toBe(201);
    ids.model = created.body.id;
    ids.spareModel = (
      await api("POST", "models", { json: { ...kit, kitNumber: "61079" } })
    ).body.id;
    expect((await api("POST", "models", { json: { ...kit, kitNumber: " 61078 " } })).status).toBe(
      409,
    );
    expect(
      (await api("POST", "models", { json: { ...kit, manufacturerId: 9999 } })).body.error,
    ).toBe("manufacturer_not_found");

    expect((await api("GET", "models?q=spit&tag=WWII")).body).toHaveLength(1);
    expect((await api("GET", "models?manufacturerId=abc")).body.error).toBe("validation_error");
    expect((await api("GET", "models/field-options")).body.scales).toEqual(["1:48"]);

    expect(
      (await api("POST", `models/${ids.model}/paints`, { json: { paintId: ids.paint } })).status,
    ).toBe(201);
    expect(
      (await api("POST", `models/${ids.model}/paints`, { json: { paintId: ids.paint } })).status,
    ).toBe(409);
    expect(
      (await api("POST", `models/${ids.model}/paints`, { json: { paintId: 9999 } })).body.error,
    ).toBe("paint_not_found");
    expect((await api("POST", "models/9999/paints", { json: { paintId: ids.paint } })).status).toBe(
      404,
    );
    expect(
      (await api("POST", `models/${ids.spareModel}/paints`, { json: { paintId: ids.spare } }))
        .status,
    ).toBe(201);
    expect((await api("DELETE", `models/${ids.spareModel}/paints/${ids.spare}`)).status).toBe(204);

    expect(
      (await api("PATCH", `models/${ids.model}`, { json: { difficulty: "Easy" } })).status,
    ).toBe(200);
    expect(
      (await api("PATCH", `models/${ids.spareModel}`, { json: { kitNumber: "61078" } })).status,
    ).toBe(409);
    expect((await api("PATCH", "models/9999", { json: { name: "x" } })).status).toBe(404);
  });

  it("tags", async () => {
    expect((await api("GET", "tags")).body).toHaveLength(1);
    expect((await api("POST", "tags", { json: { name: "Aircraft" } })).status).toBe(201);
    expect((await api("POST", "tags", { json: { name: "Aircraft" } })).status).toBe(200);
  });

  it("inventory", async () => {
    const owned = await api("POST", "inventory/models", { json: { modelId: ids.model } });
    expect(owned.status).toBe(201);
    ids.owned = owned.body.id;
    expect((await api("POST", "inventory/models", { json: { modelId: 9999 } })).body.error).toBe(
      "model_not_found",
    );
    expect((await api("GET", "inventory/models")).body).toHaveLength(1);
    expect(
      (await api("PATCH", `inventory/models/${ids.owned}`, { json: { quantity: 2 } })).body
        .quantity,
    ).toBe(2);
    expect((await api("PATCH", "inventory/models/9999", { json: { quantity: 2 } })).status).toBe(
      404,
    );

    const stock = await api("POST", "inventory/paints", {
      json: { paintId: ids.paint, purchasePrice: 3.5 },
    });
    expect(stock.status).toBe(201);
    ids.stock = stock.body.id;
    expect((await api("POST", "inventory/paints", { json: { paintId: 9999 } })).body.error).toBe(
      "paint_not_found",
    );
    expect((await api("GET", "inventory/paints?fillLevel=Full")).body).toHaveLength(1);
    expect((await api("GET", "inventory/paints?fillLevel=Brimming")).status).toBe(400);
    expect(
      (await api("PATCH", `inventory/paints/${ids.stock}`, { json: { fillLevel: "Low" } })).status,
    ).toBe(200);
    expect(
      (await api("PATCH", "inventory/paints/9999", { json: { fillLevel: "Low" } })).status,
    ).toBe(404);
    expect((await api("GET", `paints/${ids.paint}`)).body.inventory).toHaveLength(1);
    expect((await api("GET", `models/${ids.model}`)).body.availability.ownedCount).toBe(1);
  });

  it("projects", async () => {
    const project = await api("POST", "projects", {
      json: { modelId: ids.model, name: "Spitfire build" },
    });
    expect(project.status).toBe(201);
    ids.project = project.body.id;
    expect((await api("POST", "projects", { json: { modelId: 9999, name: "x" } })).body.error).toBe(
      "model_not_found",
    );
    const [photo] = await db
      .insert(schema.projectPhotos)
      .values({ projectId: ids.project!, filename: "a.jpg" })
      .returning();

    expect((await api("GET", "projects?status=Planned")).body).toHaveLength(1);
    expect((await api("GET", "projects?status=Done")).status).toBe(400);
    const started = await api("PATCH", `projects/${ids.project}`, {
      json: { status: "In Progress", coverPhotoId: photo!.id },
    });
    expect(started.body.startedAt).toEqual(expect.any(String));
    expect(
      (await api("PATCH", `projects/${ids.project}`, { json: { coverPhotoId: 9999 } })).body.error,
    ).toBe("invalid_cover_photo");
    expect((await api("PATCH", "projects/9999", { json: { name: "x" } })).status).toBe(404);
    expect((await api("GET", "projects")).body[0].coverPhotoUrl).toEqual(expect.any(String));

    const entry = await api("POST", `projects/${ids.project}/log`, { json: { title: "Primed" } });
    expect(entry.status).toBe(201);
    expect((await api("POST", "projects/9999/log", { json: { title: "x" } })).status).toBe(404);
    expect((await api("GET", `projects/${ids.project}/log`)).body).toHaveLength(1);
    expect((await api("GET", "projects/9999/log")).status).toBe(404);
    expect(
      (
        await api("PATCH", `projects/${ids.project}/log/${entry.body.id}`, {
          json: { title: "Primed!" },
        })
      ).status,
    ).toBe(200);
    // The entry belongs to ids.project, not to another build's URL.
    expect(
      (await api("PATCH", `projects/9999/log/${entry.body.id}`, { json: { title: "x" } })).status,
    ).toBe(404);

    expect(
      (await api("POST", `projects/${ids.project}/paints`, { json: { paintId: ids.paint } }))
        .status,
    ).toBe(201);
    expect(
      (await api("POST", `projects/${ids.project}/paints`, { json: { paintId: ids.paint } }))
        .status,
    ).toBe(409);
    expect(
      (await api("POST", `projects/${ids.project}/paints`, { json: { paintId: 9999 } })).status,
    ).toBe(400);
    expect(
      (await api("POST", "projects/9999/paints", { json: { paintId: ids.paint } })).status,
    ).toBe(404);

    const detail = await api("GET", `projects/${ids.project}`);
    expect(detail.body.photos).toHaveLength(1);
    expect(detail.body.usedPaints).toHaveLength(1);
    expect((await api("GET", "projects/9999")).status).toBe(404);
    expect((await api("GET", `models/${ids.model}`)).body.projects[0].coverPhotoUrl).toEqual(
      expect.any(String),
    );

    await api("POST", `projects/${ids.project}/log`, { json: { title: "Painted" } });
    const second = (await api("GET", `projects/${ids.project}/log`)).body[1];
    expect((await api("DELETE", `projects/${ids.project}/log/${second.id}`)).status).toBe(204);
    expect((await api("DELETE", `projects/${ids.project}/log/${second.id}`)).status).toBe(404);
    expect((await api("DELETE", `projects/${ids.project}/paints/${ids.paint}`)).status).toBe(204);
  });

  it("supplies", async () => {
    const supply = await api("POST", "supplies", { json: { name: "Cement", category: "cement" } });
    expect(supply.status).toBe(201);
    expect((await api("GET", "supplies?lowStock=true&category=cement")).body).toHaveLength(1);
    expect((await api("GET", "supplies?lowStock=yes")).status).toBe(400);
    expect((await api("GET", `supplies/${supply.body.id}`)).status).toBe(200);
    expect((await api("GET", "supplies/9999")).status).toBe(404);
    expect(
      (await api("PATCH", `supplies/${supply.body.id}`, { json: { quantity: 3 } })).status,
    ).toBe(200);
    expect((await api("PATCH", "supplies/9999", { json: { quantity: 3 } })).status).toBe(404);
    expect((await api("DELETE", `supplies/${supply.body.id}`)).status).toBe(204);
  });

  it("shopping list and wishlist", async () => {
    const item = await api("POST", "shopping-list", {
      json: { paintId: ids.paint, description: "Black" },
    });
    expect(item.status).toBe(201);
    expect(
      (await api("POST", "shopping-list", { json: { paintId: 9999, description: "x" } })).status,
    ).toBe(400);
    expect((await api("GET", "shopping-list?purchased=false")).body).toHaveLength(1);
    expect((await api("PATCH", `shopping-list/${item.body.id}/purchased`)).body.purchased).toBe(
      true,
    );
    expect((await api("PATCH", "shopping-list/9999/purchased")).status).toBe(404);

    const wish = await api("POST", "wishlist", {
      json: { description: "Airbrush", targetPrice: 120 },
    });
    expect(wish.status).toBe(201);
    expect(
      (await api("POST", "wishlist", { json: { paintId: 9999, description: "x" } })).status,
    ).toBe(400);
    expect((await api("GET", "wishlist")).body).toHaveLength(1);
    expect(
      (await api("PATCH", `wishlist/${wish.body.id}`, { json: { priority: "high" } })).status,
    ).toBe(200);
    expect((await api("PATCH", "wishlist/9999", { json: { priority: "high" } })).status).toBe(404);
    expect((await api("POST", `wishlist/${wish.body.id}/move-to-shopping-list`)).status).toBe(201);
    expect((await api("POST", "wishlist/9999/move-to-shopping-list")).status).toBe(404);
    const other = await api("POST", "wishlist", { json: { description: "Putty" } });
    expect((await api("DELETE", `wishlist/${other.body.id}`)).status).toBe(204);
  });

  it("dashboard", async () => {
    const { body } = await api("GET", "dashboard");
    expect(body.totalModelKits).toBe(2);
    expect(body.recentActivity[0].projectName).toBe("Spitfire build");
  });

  it("import and export", async () => {
    const mfrs = await api(
      "POST",
      "import/manufacturers",
      upload("m.csv", "name,slug\nAirfix,airfix\nTamiya,tamiya\n"),
    );
    expect(mfrs.body).toEqual({ imported: 1, skipped: 1, errors: [] });
    const paints = await api(
      "POST",
      "import/paints",
      upload(
        "p.json",
        JSON.stringify([
          { manufacturerId: ids.manufacturer, productCode: "X-3", name: "Blue", type: "Acrylic" },
          {},
        ]),
      ),
    );
    expect(paints.body.imported).toBe(1);
    expect(paints.body.errors[0].row).toBe(2);
    const models = await api(
      "POST",
      "import/models",
      upload("k.csv", `manufacturerId,kitNumber,name\n${ids.manufacturer},61080,Zero\n`),
    );
    expect(models.body.imported).toBe(1);
    expect((await api("POST", "import/models", upload("k.txt", "x"))).body.error).toBe(
      "unsupported_file_type",
    );
    expect((await api("POST", "import/models", upload("k.json", "{not json"))).body.error).toBe(
      "invalid_json_format",
    );
    expect((await api("POST", "import/models", { form: new FormData() })).body.error).toBe(
      "no_file",
    );
    expect((await api("POST", "import/models", { json: {} })).body.error).toBe("no_file");

    expect((await api("GET", "export/all")).body.modelPaints).toHaveLength(1);
    expect((await api("GET", "export/manufacturers")).body).toHaveLength(2);
    expect((await api("GET", "export/paints")).body).toHaveLength(3);
    expect((await api("GET", "export/models")).body).toHaveLength(3);
  });

  it("deletes, and refuses to delete what's still in use", async () => {
    expect((await api("DELETE", `paints/${ids.paint}`)).body.error).toBe("in_use");
    expect((await api("DELETE", `paints/${ids.spare}`)).status).toBe(204);
    expect((await api("DELETE", `models/${ids.model}`)).body.message).toMatch(
      /1 owned entry, 1 build/,
    );
    expect((await api("DELETE", `models/${ids.spareModel}`)).status).toBe(204);
    expect((await api("DELETE", `projects/${ids.project}`)).status).toBe(204);
    expect((await api("DELETE", `projects/${ids.project}`)).status).toBe(404);
    expect((await api("DELETE", `inventory/models/${ids.owned}`)).status).toBe(204);
    expect((await api("DELETE", `inventory/paints/${ids.stock}`)).status).toBe(204);
  });

  it("serves the spec itself", async () => {
    const { body } = await api("GET", "openapi.json");
    expect(body.openapi).toBe("3.1.0");
  });

  it("hit every documented endpoint with a success at least once", () => {
    const all = openapi.endpoints.map((e) => `${e.method} ${e.path}`);
    expect(all.filter((key) => !exercised.has(key))).toEqual([]);
  });
});

// --- 3. The committed file is current -----------------------------------------------

describe("docs/openapi.json", () => {
  it("is what `npm run openapi` writes", () => {
    const committed = readFileSync(new URL("../../docs/openapi.json", import.meta.url), "utf8");
    expect(committed, "docs/openapi.json is stale: run `npm run openapi`").toBe(
      openapi.renderOpenApiJson(),
    );
  });

  it("carries the app version and lists every path", () => {
    const doc = openapi.buildOpenApiDocument();
    expect(doc.info.version).toBe(
      JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version,
    );
    expect(Object.keys(doc.paths ?? {}).toSorted()).toEqual(
      [...new Set(openapi.endpoints.map((e) => openapi.openApiPath(e.path)))].toSorted(),
    );
  });
});
