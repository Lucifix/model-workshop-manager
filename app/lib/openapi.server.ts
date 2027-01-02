/**
 * The data API's OpenAPI document, generated from one list of endpoints.
 *
 * Every route in the token-reachable layout of routes.ts (api.data.ts) must
 * appear in `endpoints` below with exactly the methods it answers, and every
 * response it can send must match the schema listed for its status code.
 * openapi.contract.test.ts enforces all three, and also that the committed
 * docs/openapi.json is current (regenerate it with `npm run openapi`).
 *
 * Login-only routes (account, tokens, backups, settings, catalog lookup,
 * uploads) are deliberately left out: they aren't part of the public API.
 */
import { z } from "zod";
import {
  createDocument,
  type ZodOpenApiOperationObject,
  type ZodOpenApiResponseObject,
} from "zod-openapi";
import packageJson from "../../package.json";
import {
  buildLogCreateSchema,
  buildLogUpdateSchema,
  manufacturerCreateSchema,
  modelCreateSchema,
  modelListQuerySchema,
  modelPaintCreateSchema,
  modelUpdateSchema,
  ownedModelCreateSchema,
  ownedModelUpdateSchema,
  paintCreateSchema,
  paintInventoryCreateSchema,
  paintInventoryListQuerySchema,
  paintInventoryUpdateSchema,
  paintListQuerySchema,
  paintUpdateSchema,
  projectCreateSchema,
  projectListQuerySchema,
  projectPaintCreateSchema,
  projectUpdateSchema,
  shoppingListCreateSchema,
  shoppingListQuerySchema,
  supplyCreateSchema,
  supplyListQuerySchema,
  supplyUpdateSchema,
  tagCreateSchema,
  wishlistCreateSchema,
  wishlistUpdateSchema,
} from "./schemas";
import {
  buildLogEntrySchema,
  dashboardSchema,
  duplicateModelErrorSchema,
  errorSchema,
  exportAllSchema,
  importResultSchema,
  manufacturerListItemSchema,
  manufacturerSchema,
  modelDetailSchema,
  modelFieldOptionsSchema,
  modelListItemSchema,
  modelPaintSchema,
  modelSchema,
  ownedModelListItemSchema,
  ownedModelSchema,
  paintDetailSchema,
  paintInventoryListItemSchema,
  paintInventorySchema,
  paintListPageSchema,
  paintSchema,
  projectDetailSchema,
  projectListItemSchema,
  projectPaintSchema,
  projectSchema,
  shoppingListItemSchema,
  shoppingListRowSchema,
  supplySchema,
  tagSchema,
  validationErrorSchema,
  wishlistItemSchema,
  wishlistRowSchema,
} from "./apiResponses.server";

export type HttpMethod = "get" | "post" | "patch" | "delete";

type ResponseSpec = { description: string; schema?: z.ZodType };

export interface Endpoint {
  method: HttpMethod;
  /** As written in routes.ts, without the leading "api/": "models/:id". */
  path: string;
  tag: string;
  summary: string;
  description?: string;
  query?: z.ZodObject;
  body?: z.ZodType;
  /** multipart/form-data with one `file` field (the import endpoints). */
  upload?: true;
  /** Success response(s) plus any error the route itself can send. The
   * errors every endpoint shares (bad id, bad body, auth) are added for you. */
  responses: Record<number, ResponseSpec>;
}

/** Gives a request body a component name, so generated clients get a
 * ModelCreate type instead of an anonymous one per endpoint. */
const named = <T extends z.ZodType>(schema: T, id: string): T => schema.meta({ id }) as T;
const ok = (description: string, schema: z.ZodType): ResponseSpec => ({ description, schema });
const created = (schema: z.ZodType): ResponseSpec => ({ description: "Created.", schema });
const deleted: ResponseSpec = { description: "Deleted (or already gone)." };
const missing: ResponseSpec = { description: "No such row.", schema: errorSchema };
const array = (schema: z.ZodType) => z.array(schema);
const badReference = (codes: string[]): ResponseSpec => ({
  description: `The body names a row that doesn't exist: ${codes.map((c) => `\`${c}\``).join(", ")}.`,
  schema: errorSchema,
});
const alreadyLinked: ResponseSpec = {
  description: "`already_linked`: that paint is already on the list.",
  schema: errorSchema,
};
const inUse: ResponseSpec = {
  description: "`in_use`: other rows still point at this one; `message` says which.",
  schema: errorSchema,
};

export const endpoints: Endpoint[] = [
  // --- Manufacturers --------------------------------------------------------
  {
    method: "get",
    path: "manufacturers",
    tag: "Manufacturers",
    summary: "List manufacturers",
    responses: {
      200: ok(
        "All manufacturers, with how many paints each has.",
        array(manufacturerListItemSchema),
      ),
    },
  },
  {
    method: "post",
    path: "manufacturers",
    tag: "Manufacturers",
    summary: "Add a manufacturer",
    body: named(manufacturerCreateSchema, "ManufacturerCreate"),
    responses: { 201: created(manufacturerSchema) },
  },
  {
    method: "get",
    path: "manufacturers/:id",
    tag: "Manufacturers",
    summary: "Get a manufacturer",
    responses: { 200: ok("The manufacturer.", manufacturerSchema), 404: missing },
  },

  // --- Paints (catalog) -----------------------------------------------------
  {
    method: "get",
    path: "paints",
    tag: "Paints",
    summary: "Search the paint catalog",
    description:
      "Paged and sorted by name. Each row includes your inventory entries for that paint.",
    query: paintListQuerySchema,
    responses: { 200: ok("One page of paints.", paintListPageSchema) },
  },
  {
    method: "post",
    path: "paints",
    tag: "Paints",
    summary: "Add a paint to the catalog",
    body: named(paintCreateSchema, "PaintCreate"),
    responses: { 201: created(paintSchema), 400: badReference(["manufacturer_not_found"]) },
  },
  {
    method: "get",
    path: "paints/:id",
    tag: "Paints",
    summary: "Get a paint",
    responses: {
      200: ok("The paint, its manufacturer and your inventory of it.", paintDetailSchema),
      404: missing,
    },
  },
  {
    method: "patch",
    path: "paints/:id",
    tag: "Paints",
    summary: "Update a paint",
    description: "Only the fields you send change.",
    body: named(paintUpdateSchema, "PaintUpdate"),
    responses: {
      200: ok("The updated paint.", paintSchema),
      400: badReference(["manufacturer_not_found"]),
      404: missing,
    },
  },
  {
    method: "delete",
    path: "paints/:id",
    tag: "Paints",
    summary: "Delete a paint",
    description:
      "Refused while the paint is in your inventory, on a model's paint list, used in a build, or on the shopping list.",
    responses: { 204: deleted, 409: inUse },
  },

  // --- Models (catalog) -----------------------------------------------------
  {
    method: "get",
    path: "models",
    tag: "Models",
    summary: "List or search model kits",
    description:
      "All matching kits, with manufacturer, your ownership entries and tags. Not paged.",
    query: modelListQuerySchema,
    responses: { 200: ok("Matching kits.", array(modelListItemSchema)) },
  },
  {
    method: "post",
    path: "models",
    tag: "Models",
    summary: "Add a model kit",
    description:
      "`tagNames` creates any tags that don't exist yet. Refused with 409 when the manufacturer already has a kit with the same number, ignoring case and spaces.",
    body: named(modelCreateSchema, "ModelCreate"),
    responses: {
      201: created(modelSchema),
      400: badReference(["manufacturer_not_found"]),
      409: { description: "Duplicate kit.", schema: duplicateModelErrorSchema },
    },
  },
  {
    method: "get",
    path: "models/field-options",
    tag: "Models",
    summary: "Scales, categories and difficulties in use",
    responses: { 200: ok("Distinct values, sorted.", modelFieldOptionsSchema) },
  },
  {
    method: "get",
    path: "models/:id",
    tag: "Models",
    summary: "Get a model kit",
    description:
      "Includes the paints it needs and whether you own them, your ownership entries, and builds of it.",
    responses: { 200: ok("The kit.", modelDetailSchema), 404: missing },
  },
  {
    method: "patch",
    path: "models/:id",
    tag: "Models",
    summary: "Update a model kit",
    description:
      "Only the fields you send change. `tagNames`, if sent, replaces the kit's tags. Same duplicate rule as adding a kit.",
    body: named(modelUpdateSchema, "ModelUpdate"),
    responses: {
      200: ok("The updated kit.", modelSchema),
      400: badReference(["manufacturer_not_found"]),
      404: missing,
      409: { description: "Duplicate kit.", schema: duplicateModelErrorSchema },
    },
  },
  {
    method: "delete",
    path: "models/:id",
    tag: "Models",
    summary: "Delete a model kit",
    description: "Refused while you have ownership entries or builds of it.",
    responses: { 204: deleted, 409: inUse },
  },
  {
    method: "post",
    path: "models/:id/paints",
    tag: "Models",
    summary: "Add a paint to a kit's paint list",
    body: named(modelPaintCreateSchema, "ModelPaintCreate"),
    responses: {
      201: created(modelPaintSchema),
      400: badReference(["paint_not_found"]),
      404: missing,
      409: alreadyLinked,
    },
  },
  {
    method: "delete",
    path: "models/:id/paints/:paintId",
    tag: "Models",
    summary: "Remove a paint from a kit's paint list",
    responses: { 204: deleted },
  },

  // --- Tags -----------------------------------------------------------------
  {
    method: "get",
    path: "tags",
    tag: "Tags",
    summary: "List tags",
    responses: { 200: ok("All tags, by name.", array(tagSchema)) },
  },
  {
    method: "post",
    path: "tags",
    tag: "Tags",
    summary: "Add a tag",
    body: named(tagCreateSchema, "TagCreate"),
    responses: {
      200: ok("A tag with that name already existed; this is it.", tagSchema),
      201: created(tagSchema),
    },
  },

  // --- Inventory --------------------------------------------------------------
  {
    method: "get",
    path: "inventory/models",
    tag: "Inventory",
    summary: "List kits you own",
    responses: {
      200: ok("Your ownership entries, each with its kit.", array(ownedModelListItemSchema)),
    },
  },
  {
    method: "post",
    path: "inventory/models",
    tag: "Inventory",
    summary: "Add a kit to your inventory",
    body: named(ownedModelCreateSchema, "OwnedModelCreate"),
    responses: { 201: created(ownedModelSchema), 400: badReference(["model_not_found"]) },
  },
  {
    method: "patch",
    path: "inventory/models/:id",
    tag: "Inventory",
    summary: "Update an owned kit entry",
    description: "Only the fields you send change. The entry keeps its id.",
    body: named(ownedModelUpdateSchema, "OwnedModelUpdate"),
    responses: {
      200: ok("The updated entry.", ownedModelSchema),
      400: badReference(["model_not_found"]),
      404: missing,
    },
  },
  {
    method: "delete",
    path: "inventory/models/:id",
    tag: "Inventory",
    summary: "Remove an owned kit entry",
    responses: { 204: deleted },
  },
  {
    method: "get",
    path: "inventory/paints",
    tag: "Inventory",
    summary: "List paints you own",
    query: paintInventoryListQuerySchema,
    responses: {
      200: ok("Your paint inventory, each with its paint.", array(paintInventoryListItemSchema)),
    },
  },
  {
    method: "post",
    path: "inventory/paints",
    tag: "Inventory",
    summary: "Add a paint to your inventory",
    body: named(paintInventoryCreateSchema, "PaintInventoryCreate"),
    responses: { 201: created(paintInventorySchema), 400: badReference(["paint_not_found"]) },
  },
  {
    method: "patch",
    path: "inventory/paints/:id",
    tag: "Inventory",
    summary: "Update a paint inventory entry",
    description: "Only the fields you send change.",
    body: named(paintInventoryUpdateSchema, "PaintInventoryUpdate"),
    responses: {
      200: ok("The updated entry.", paintInventorySchema),
      400: badReference(["paint_not_found"]),
      404: missing,
    },
  },
  {
    method: "delete",
    path: "inventory/paints/:id",
    tag: "Inventory",
    summary: "Remove a paint inventory entry",
    responses: { 204: deleted },
  },

  // --- Projects (builds) --------------------------------------------------------
  {
    method: "get",
    path: "projects",
    tag: "Projects",
    summary: "List builds",
    query: projectListQuerySchema,
    responses: { 200: ok("Your builds, each with its kit.", array(projectListItemSchema)) },
  },
  {
    method: "post",
    path: "projects",
    tag: "Projects",
    summary: "Start a build",
    body: named(projectCreateSchema, "ProjectCreate"),
    responses: { 201: created(projectSchema), 400: badReference(["model_not_found"]) },
  },
  {
    method: "get",
    path: "projects/:id",
    tag: "Projects",
    summary: "Get a build",
    description: "Includes its kit, build log, photos and the paints used.",
    responses: { 200: ok("The build.", projectDetailSchema), 404: missing },
  },
  {
    method: "patch",
    path: "projects/:id",
    tag: "Projects",
    summary: "Update a build",
    description:
      "Only the fields you send change. Moving to In Progress or Completed sets `startedAt`/`completedAt` the first time, unless you send them.",
    body: named(projectUpdateSchema, "ProjectUpdate"),
    responses: {
      200: ok("The updated build.", projectSchema),
      400: {
        description:
          "`model_not_found`, or `invalid_cover_photo` when `coverPhotoId` isn't one of this build's photos.",
        schema: errorSchema,
      },
      404: missing,
    },
  },
  {
    method: "delete",
    path: "projects/:id",
    tag: "Projects",
    summary: "Delete a build",
    description: "Also deletes its build log, photos and paint list. The kit stays.",
    responses: { 204: { description: "Deleted." }, 404: missing },
  },
  {
    method: "get",
    path: "projects/:id/log",
    tag: "Projects",
    summary: "List a build's log entries",
    responses: { 200: ok("The build's log entries.", array(buildLogEntrySchema)), 404: missing },
  },
  {
    method: "post",
    path: "projects/:id/log",
    tag: "Projects",
    summary: "Add a build log entry",
    body: named(buildLogCreateSchema, "BuildLogCreate"),
    responses: { 201: created(buildLogEntrySchema), 404: missing },
  },
  {
    method: "patch",
    path: "projects/:id/log/:entryId",
    tag: "Projects",
    summary: "Update a build log entry",
    body: named(buildLogUpdateSchema, "BuildLogUpdate"),
    responses: { 200: ok("The updated entry.", buildLogEntrySchema), 404: missing },
  },
  {
    method: "delete",
    path: "projects/:id/log/:entryId",
    tag: "Projects",
    summary: "Delete a build log entry",
    responses: { 204: { description: "Deleted." }, 404: missing },
  },
  {
    method: "post",
    path: "projects/:id/paints",
    tag: "Projects",
    summary: "Add a paint to a build",
    body: named(projectPaintCreateSchema, "ProjectPaintCreate"),
    responses: {
      201: created(projectPaintSchema),
      400: badReference(["paint_not_found"]),
      404: missing,
      409: alreadyLinked,
    },
  },
  {
    method: "delete",
    path: "projects/:id/paints/:paintId",
    tag: "Projects",
    summary: "Remove a paint from a build",
    responses: { 204: deleted },
  },

  // --- Supplies -------------------------------------------------------------
  {
    method: "get",
    path: "supplies",
    tag: "Supplies",
    summary: "List supplies",
    query: supplyListQuerySchema,
    responses: { 200: ok("Matching supplies, by name.", array(supplySchema)) },
  },
  {
    method: "post",
    path: "supplies",
    tag: "Supplies",
    summary: "Add a supply",
    body: named(supplyCreateSchema, "SupplyCreate"),
    responses: { 201: created(supplySchema) },
  },
  {
    method: "get",
    path: "supplies/:id",
    tag: "Supplies",
    summary: "Get a supply",
    responses: { 200: ok("The supply.", supplySchema), 404: missing },
  },
  {
    method: "patch",
    path: "supplies/:id",
    tag: "Supplies",
    summary: "Update a supply",
    description: "Only the fields you send change.",
    body: named(supplyUpdateSchema, "SupplyUpdate"),
    responses: { 200: ok("The updated supply.", supplySchema), 404: missing },
  },
  {
    method: "delete",
    path: "supplies/:id",
    tag: "Supplies",
    summary: "Delete a supply",
    responses: { 204: deleted },
  },

  // --- Shopping list and wishlist ------------------------------------------------
  {
    method: "get",
    path: "shopping-list",
    tag: "Lists",
    summary: "List shopping list items",
    query: shoppingListQuerySchema,
    responses: {
      200: ok("Items, each with its paint if it has one.", array(shoppingListRowSchema)),
    },
  },
  {
    method: "post",
    path: "shopping-list",
    tag: "Lists",
    summary: "Add a shopping list item",
    body: named(shoppingListCreateSchema, "ShoppingListItemCreate"),
    responses: { 201: created(shoppingListItemSchema), 400: badReference(["paint_not_found"]) },
  },
  {
    method: "patch",
    path: "shopping-list/:id/purchased",
    tag: "Lists",
    summary: "Mark a shopping list item as bought",
    description: "No body. Sets `purchased` and `purchasedAt`.",
    responses: { 200: ok("The updated item.", shoppingListItemSchema), 404: missing },
  },
  {
    method: "get",
    path: "wishlist",
    tag: "Lists",
    summary: "List wishlist items",
    responses: { 200: ok("Items, each with its paint if it has one.", array(wishlistRowSchema)) },
  },
  {
    method: "post",
    path: "wishlist",
    tag: "Lists",
    summary: "Add a wishlist item",
    body: named(wishlistCreateSchema, "WishlistItemCreate"),
    responses: { 201: created(wishlistItemSchema), 400: badReference(["paint_not_found"]) },
  },
  {
    method: "patch",
    path: "wishlist/:id",
    tag: "Lists",
    summary: "Update a wishlist item",
    description: "Only the fields you send change.",
    body: named(wishlistUpdateSchema, "WishlistItemUpdate"),
    responses: {
      200: ok("The updated item.", wishlistItemSchema),
      400: badReference(["paint_not_found"]),
      404: missing,
    },
  },
  {
    method: "delete",
    path: "wishlist/:id",
    tag: "Lists",
    summary: "Delete a wishlist item",
    responses: { 204: deleted },
  },
  {
    method: "post",
    path: "wishlist/:id/move-to-shopping-list",
    tag: "Lists",
    summary: "Move a wishlist item to the shopping list",
    description: "No body. Creates the shopping list item and deletes the wishlist item.",
    responses: { 201: created(shoppingListItemSchema), 404: missing },
  },

  // --- Dashboard ------------------------------------------------------------
  {
    method: "get",
    path: "dashboard",
    tag: "Dashboard",
    summary: "Totals and recent activity",
    responses: { 200: ok("Dashboard numbers.", dashboardSchema) },
  },

  // --- Import and export ------------------------------------------------------
  ...(
    [
      ["manufacturers", "name, slug, website", "the same slug"],
      [
        "paints",
        "manufacturerId, productCode, name, type, finish, sizeMl, colorHex, colorFamily, notes, source, sourceUrl",
        "the same manufacturer and product code",
      ],
      [
        "models",
        "manufacturerId, kitNumber, name, scale, category, difficulty, partCount, description, source, sourceUrl, imageUrl, instructionUrl, barcode",
        "the same manufacturer and kit number (ignoring case and spaces)",
      ],
    ] as const
  ).map(([kind, columns, duplicate]): Endpoint => ({
    method: "post",
    path: `import/${kind}`,
    tag: "Import and export",
    summary: `Import ${kind} from CSV or JSON`,
    description: `Send a \`.csv\` file (header row first) or a \`.json\` file (an array of objects) as the \`file\` field. Columns: ${columns}. Rows matching an existing row with ${duplicate} are skipped. Not a dry run: rows are saved as they're read.`,
    upload: true,
    responses: {
      200: ok("What was imported, skipped, and why.", importResultSchema),
      400: {
        description: "`no_file`, `unsupported_file_type` or `invalid_json_format`.",
        schema: errorSchema,
      },
    },
  })),
  {
    method: "get",
    path: "export/all",
    tag: "Import and export",
    summary: "Export the whole catalog",
    responses: { 200: ok("Manufacturers, paints, models and model paint lists.", exportAllSchema) },
  },
  {
    method: "get",
    path: "export/manufacturers",
    tag: "Import and export",
    summary: "Export manufacturers",
    responses: { 200: ok("All manufacturers.", array(manufacturerSchema)) },
  },
  {
    method: "get",
    path: "export/paints",
    tag: "Import and export",
    summary: "Export paints",
    responses: { 200: ok("All paints.", array(paintSchema)) },
  },
  {
    method: "get",
    path: "export/models",
    tag: "Import and export",
    summary: "Export models",
    responses: { 200: ok("All models.", array(modelSchema)) },
  },

  // --- The spec itself ----------------------------------------------------------
  {
    method: "get",
    path: "openapi.json",
    tag: "Meta",
    summary: "This OpenAPI document",
    description: "Describes the API of the running version.",
    responses: { 200: ok("An OpenAPI 3.1 document.", z.record(z.string(), z.unknown())) },
  },
];

const ID_PARAM = /:([A-Za-z]+)/g;

/** "models/:id/paints/:paintId" → "/api/models/{id}/paints/{paintId}" */
export function openApiPath(path: string): string {
  return `/api/${path.replace(ID_PARAM, "{$1}")}`;
}

function pathParams(path: string): z.ZodObject | undefined {
  const names = [...path.matchAll(ID_PARAM)].map((m) => m[1]!);
  if (names.length === 0) {
    return undefined;
  }
  return z.object(Object.fromEntries(names.map((name) => [name, z.number().int().positive()])));
}

const json = (schema: z.ZodType) => ({ "application/json": { schema } });

function operation(endpoint: Endpoint): ZodOpenApiOperationObject {
  const params = pathParams(endpoint.path);
  const isWrite = endpoint.method !== "get";
  const responses: Record<string, ZodOpenApiResponseObject> = {};

  for (const [status, spec] of Object.entries(endpoint.responses)) {
    responses[status] = {
      description: spec.description,
      ...(spec.schema ? { content: json(spec.schema) } : {}),
    };
  }

  // Errors any endpoint of this shape can send, merged with the route's own.
  const badRequest: string[] = [];
  if (params) {
    badRequest.push("`invalid_id` when an id in the path isn't a positive integer");
  }
  if (endpoint.body) {
    badRequest.push("`invalid_json` when the body isn't JSON");
  }
  if (endpoint.body || endpoint.query) {
    badRequest.push("`validation_error` when it doesn't match the schema");
  }
  if (badRequest.length > 0) {
    const own = endpoint.responses[400];
    const schemas = [
      errorSchema,
      ...(endpoint.body || endpoint.query ? [validationErrorSchema] : []),
    ];
    responses["400"] = {
      description: [
        own?.description.replace(/\.$/, ""),
        ...badRequest.map((s) => s[0]!.toUpperCase() + s.slice(1)),
      ]
        .filter(Boolean)
        .join(". ")
        .concat("."),
      content: json(schemas.length > 1 ? z.union(schemas) : schemas[0]!),
    };
  }
  responses["401"] = {
    description:
      "`invalid_token` (bad, expired or revoked token; sent with `WWW-Authenticate`), or `unauthenticated` (no token and no login).",
    content: json(errorSchema),
  };
  if (isWrite) {
    responses["403"] = {
      description: "`insufficient_scope`: a read-only token tried to change something.",
      content: json(errorSchema),
    };
  }

  return {
    tags: [endpoint.tag],
    summary: endpoint.summary,
    ...(endpoint.description ? { description: endpoint.description } : {}),
    operationId: operationId(endpoint),
    requestParams: {
      ...(params ? { path: params } : {}),
      ...(endpoint.query ? { query: endpoint.query } : {}),
    },
    ...(endpoint.body ? { requestBody: { required: true, content: json(endpoint.body) } } : {}),
    ...(endpoint.upload
      ? {
          requestBody: {
            required: true,
            content: {
              "multipart/form-data": {
                schema: z.object({
                  file: z.string().meta({ format: "binary", description: "A .csv or .json file." }),
                }),
              },
            },
          },
        }
      : {}),
    responses,
  };
}

/** "post models/:id/paints" → "postModelsIdPaints" — stable names for
 * generated clients. */
function operationId(endpoint: Endpoint): string {
  const words = endpoint.path
    .replace(".json", "")
    .split(/[/:-]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1));
  return endpoint.method + words.join("");
}

// drizzle-zod gives every integer and real column the bounds of a JS safe
// integer (and reals ±2^47). They say nothing useful and swamp the spec.
const NOISE_BOUND = 140737488355327;

export function buildOpenApiDocument(): ReturnType<typeof createDocument> {
  const paths: Record<string, Record<string, ZodOpenApiOperationObject>> = {};
  for (const endpoint of endpoints) {
    (paths[openApiPath(endpoint.path)] ??= {})[endpoint.method] = operation(endpoint);
  }

  return createDocument(
    {
      openapi: "3.1.0",
      info: {
        title: "Model Workshop Manager API",
        version: packageJson.version,
        description: [
          "The data API of a self-hosted Model Workshop Manager: catalog, inventory, builds and lists.",
          "",
          "**Auth:** create a token under Settings → API tokens and send it as `Authorization: Bearer mwm_…`. Read-only tokens can only use GET. Your browser login works too.",
          "",
          "**Stability:** this document is versioned with the app. Breaking changes are listed in the changelog.",
          "",
          "**Errors** are JSON with an `error` code. A method a path doesn't list gets 405 with an `Allow` header.",
        ].join("\n"),
        license: { name: "MIT", identifier: "MIT" },
      },
      servers: [{ url: "/", description: "The app you got this document from." }],
      security: [{ apiToken: [] }],
      components: {
        securitySchemes: {
          apiToken: {
            type: "http",
            scheme: "bearer",
            description: "An API token from Settings → API tokens (`mwm_…`).",
          },
        },
      },
      tags: [
        { name: "Manufacturers", description: "Paint and kit makers." },
        { name: "Paints", description: "The paint catalog: every paint, owned or not." },
        { name: "Models", description: "The kit catalog, and which paints each kit needs." },
        { name: "Tags", description: "Free-form labels on kits." },
        { name: "Inventory", description: "What you own: kits and paints." },
        { name: "Projects", description: "Builds, with their log and the paints they use." },
        { name: "Supplies", description: "Tools and consumables: brushes, cement, tape, …" },
        { name: "Lists", description: "Shopping list (buying soon) and wishlist (want, not yet)." },
        { name: "Dashboard", description: "Totals and recent activity." },
        {
          name: "Import and export",
          description: "Bulk catalog import (CSV/JSON) and export (JSON).",
        },
        { name: "Meta", description: "About the API itself." },
      ],
      paths,
    },
    {
      override: ({ jsonSchema, io }) => {
        if (typeof jsonSchema.minimum === "number" && jsonSchema.minimum <= -NOISE_BOUND) {
          delete jsonSchema.minimum;
        }
        if (typeof jsonSchema.maximum === "number" && jsonSchema.maximum >= NOISE_BOUND) {
          delete jsonSchema.maximum;
        }
        // Responses may gain fields in a minor release; don't tell strict
        // clients that an extra field is an error.
        if (io === "output" && jsonSchema.additionalProperties === false) {
          delete jsonSchema.additionalProperties;
        }
      },
    },
  );
}

/** The committed docs/openapi.json, byte for byte. */
export function renderOpenApiJson(): string {
  return `${JSON.stringify(buildOpenApiDocument(), null, 2)}\n`;
}
