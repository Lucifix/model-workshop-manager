/**
 * What the data API sends back, as Zod schemas. The OpenAPI spec is built
 * from these (see openapi.server.ts), and openapi.contract.test.ts checks
 * real responses against them, so a route that starts returning a field
 * that isn't listed here fails a test instead of drifting from the spec.
 *
 * Row schemas come straight from the Drizzle tables via drizzle-zod, so a
 * new column shows up here (and in the spec) without anyone remembering to.
 * Text columns that only *usually* hold one of a fixed set (paint type,
 * project status, …) stay plain strings: imports and older data aren't
 * held to the set, and a spec that promised an enum would be lying.
 */
import { createSelectSchema } from "drizzle-zod";
import { z } from "zod";
import {
  buildLogEntries,
  manufacturers,
  modelPaints,
  models,
  ownedModels,
  paintInventory,
  paints,
  projectPaints,
  projectPhotos,
  projects,
  shoppingListItems,
  supplies,
  tags,
  wishlistItems,
} from "../db/schema";

const oneOf = (values: readonly string[]) => `Usually one of: ${values.join(", ")}.`;

export const manufacturerSchema = createSelectSchema(manufacturers).meta({ id: "Manufacturer" });

export const paintSchema = createSelectSchema(paints, {
  type: (s) =>
    s.meta({
      description: oneOf([
        "Acrylic",
        "Enamel",
        "Lacquer",
        "Primer",
        "Wash",
        "Panel Liner",
        "Metallic",
        "Weathering",
        "Other",
      ]),
    }),
  colorHex: (s) => s.meta({ description: "#RRGGBB" }),
}).meta({ id: "Paint" });

export const modelSchema = createSelectSchema(models).meta({ id: "Model" });

export const tagSchema = createSelectSchema(tags).meta({ id: "Tag" });

export const modelPaintSchema = createSelectSchema(modelPaints).meta({ id: "ModelPaint" });

export const ownedModelSchema = createSelectSchema(ownedModels).meta({ id: "OwnedModel" });

export const paintInventorySchema = createSelectSchema(paintInventory, {
  status: (s) => s.meta({ description: oneOf(["in_stock", "empty", "discontinued"]) }),
}).meta({ id: "PaintInventory" });

export const supplySchema = createSelectSchema(supplies).meta({ id: "Supply" });

export const projectSchema = createSelectSchema(projects, {
  status: (s) =>
    s.meta({ description: oneOf(["Planned", "In Progress", "On Hold", "Completed", "Abandoned"]) }),
}).meta({ id: "Project" });

export const projectPaintSchema = createSelectSchema(projectPaints).meta({ id: "ProjectPaint" });

export const buildLogEntrySchema = createSelectSchema(buildLogEntries).meta({
  id: "BuildLogEntry",
});

export const projectPhotoSchema = createSelectSchema(projectPhotos)
  .extend({
    filename: z.string().meta({
      description:
        "File name under /uploads/projects/{projectId}/. Fetching it needs the browser login, not a token.",
    }),
  })
  .meta({ id: "ProjectPhoto" });

export const shoppingListItemSchema = createSelectSchema(shoppingListItems).meta({
  id: "ShoppingListItem",
});

export const wishlistItemSchema = createSelectSchema(wishlistItems).meta({ id: "WishlistItem" });

const coverPhotoUrl = z.string().optional().meta({
  description:
    "The pinned cover photo, else the newest photo; absent if the build has none. Needs the browser login to fetch.",
});

// --- Combined shapes -------------------------------------------------------

export const manufacturerListItemSchema = manufacturerSchema
  .extend({ paintCount: z.number().int() })
  .meta({ id: "ManufacturerListItem" });

export const paintListPageSchema = z
  .object({
    rows: z.array(
      z.object({
        paint: paintSchema,
        manufacturer: manufacturerSchema.nullable(),
        inventory: z.array(paintInventorySchema),
      }),
    ),
    hasMore: z.boolean().meta({ description: "Whether another page follows this one." }),
  })
  .meta({ id: "PaintListPage" });

export const paintDetailSchema = paintSchema
  .extend({ manufacturer: manufacturerSchema, inventory: z.array(paintInventorySchema) })
  .meta({ id: "PaintDetail" });

export const modelListItemSchema = z
  .object({
    model: modelSchema,
    manufacturer: manufacturerSchema.nullable(),
    ownership: z.array(ownedModelSchema),
    tags: z.array(tagSchema),
  })
  .meta({ id: "ModelListItem" });

export const modelDetailSchema = modelSchema
  .extend({
    manufacturer: manufacturerSchema,
    tags: z.array(tagSchema),
    requiredPaints: z.array(
      paintSchema.extend({
        usage: z.string().nullable(),
        confidence: z.string().nullable(),
        owned: z.boolean().meta({ description: "Whether any inventory entry exists for it." }),
      }),
    ),
    availability: z.object({
      totalRequired: z.number().int(),
      ownedCount: z.number().int(),
      missingCount: z.number().int(),
      coveragePercent: z.number().int(),
    }),
    ownership: z.array(ownedModelSchema),
    projects: z.array(projectSchema.extend({ coverPhotoUrl })),
  })
  .meta({ id: "ModelDetail" });

export const modelFieldOptionsSchema = z
  .object({
    scales: z.array(z.string()),
    categories: z.array(z.string()),
    difficulties: z.array(z.string()),
  })
  .meta({
    id: "ModelFieldOptions",
    description: "Distinct values already used on models, for suggestions.",
  });

export const ownedModelListItemSchema = z
  .object({ owned: ownedModelSchema, model: modelSchema.nullable() })
  .meta({ id: "OwnedModelListItem" });

export const paintInventoryListItemSchema = z
  .object({ inventory: paintInventorySchema, paint: paintSchema.nullable() })
  .meta({ id: "PaintInventoryListItem" });

export const projectListItemSchema = z
  .object({ project: projectSchema, model: modelSchema.nullable(), coverPhotoUrl })
  .meta({ id: "ProjectListItem" });

export const projectDetailSchema = projectSchema
  .extend({
    model: modelSchema,
    log: z.array(buildLogEntrySchema).meta({ description: "Newest first." }),
    photos: z.array(projectPhotoSchema),
    usedPaints: z.array(
      z.object({ projectPaint: projectPaintSchema, paint: paintSchema.nullable() }),
    ),
  })
  .meta({ id: "ProjectDetail" });

export const shoppingListRowSchema = z
  .object({ item: shoppingListItemSchema, paint: paintSchema.nullable() })
  .meta({ id: "ShoppingListRow" });

export const wishlistRowSchema = z
  .object({ item: wishlistItemSchema, paint: paintSchema.nullable() })
  .meta({ id: "WishlistRow" });

export const dashboardSchema = z
  .object({
    totalModelKits: z.number().int(),
    inProgressCount: z.number().int(),
    completedCount: z.number().int(),
    plannedCount: z.number().int(),
    totalPaints: z.number().int().meta({ description: "Distinct paints you own." }),
    paintCatalogIsEmpty: z.boolean(),
    lowStockCount: z.number().int().meta({ description: "Paints at fill level Low or Empty." }),
    totalSupplies: z.number().int(),
    lowStockSuppliesCount: z.number().int(),
    totalStashValue: z
      .number()
      .meta({ description: "Sum of purchase price × quantity, in the display currency." }),
    recentActivity: z.array(
      z.object({ projectName: z.string().optional(), title: z.string(), createdAt: z.string() }),
    ),
    recentlyAddedModels: z.array(modelSchema),
    recentlyCompletedBuilds: z.array(projectSchema),
  })
  .meta({ id: "Dashboard" });

export const importResultSchema = z
  .object({
    imported: z.number().int(),
    skipped: z
      .number()
      .int()
      .meta({ description: "Rows left out as duplicates or for missing or invalid fields." }),
    errors: z.array(
      z.object({
        row: z.number().int().meta({ description: "1-based row number in the file." }),
        error: z.string(),
      }),
    ),
  })
  .meta({ id: "ImportResult" });

export const exportAllSchema = z
  .object({
    manufacturers: z.array(manufacturerSchema),
    paints: z.array(paintSchema),
    models: z.array(modelSchema),
    modelPaints: z.array(modelPaintSchema),
  })
  .meta({ id: "CatalogExport" });

// --- Errors ------------------------------------------------------------------

export const errorSchema = z
  .object({
    error: z.string().meta({ description: "Machine-readable code, e.g. not_found." }),
    message: z
      .string()
      .optional()
      .meta({ description: "Human-readable detail, when there is one." }),
  })
  .meta({ id: "Error" });

export const validationErrorSchema = z
  .object({
    error: z.literal("validation_error"),
    details: z.object({
      formErrors: z.array(z.string()),
      fieldErrors: z.record(z.string(), z.array(z.string())),
    }),
  })
  .meta({
    id: "ValidationError",
    description: "The body or query string didn't match the schema.",
  });

export const duplicateModelErrorSchema = z
  .object({
    error: z.literal("duplicate_model"),
    message: z.string(),
    existingModelId: z.number().int(),
  })
  .meta({
    id: "DuplicateModelError",
    description: "That manufacturer already has a kit with this number (ignoring case and spaces).",
  });
