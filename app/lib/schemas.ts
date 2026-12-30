import { z } from "zod";
import {
  PAINT_TYPES,
  FILL_LEVELS,
  PROJECT_STATUSES,
  PAINT_PURPOSES,
  SUPPLY_CATEGORIES,
  CURRENCIES,
  API_TOKEN_ACCESS,
} from "../db/schema.js";

// z.string().url() accepts any scheme, including javascript:/data:/file: —
// these values later render as href/src, so use zod's http(s)-only variant.
// Exported as a plain predicate for the import routes, which validate rows
// field-by-field rather than through a schema.
export function isHttpUrl(value: string): boolean {
  return z.httpUrl().safeParse(value).success;
}

type WithoutDefaults<S extends z.ZodRawShape> = {
  [K in keyof S]: S[K] extends z.ZodDefault<infer Inner> ? Inner : S[K];
};

// Zod 4 still applies a field's .default() inside .partial(), so an update
// schema derived straight from a create schema fills every omitted field with
// its create-time default — a PATCH of just { progressPercent } would also
// reset status to "Planned" (issue #14). Strip the defaults first so a PATCH
// only touches the fields it actually sends.
function partialWithoutDefaults<S extends z.ZodRawShape>(schema: z.ZodObject<S>) {
  const shape = Object.fromEntries(
    Object.entries(schema.shape).map(([key, field]) => [
      key,
      field instanceof z.ZodDefault ? field.unwrap() : field,
    ]),
  ) as WithoutDefaults<S>;
  return z.object(shape).partial();
}

export const manufacturerCreateSchema = z.object({
  name: z.string().min(1),
  slug: z.string().min(1),
  website: z.httpUrl().optional(),
  logoUrl: z.httpUrl().optional(),
});

export const paintCreateSchema = z.object({
  manufacturerId: z.number().int().positive(),
  productCode: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(PAINT_TYPES),
  finish: z.string().optional(),
  sizeMl: z.number().positive().optional(),
  colorHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional(),
  colorFamily: z.string().optional(),
  notes: z.string().optional(),
  source: z.string().optional(),
  sourceUrl: z.httpUrl().optional(),
});
export const paintUpdateSchema = paintCreateSchema.partial();

export const modelCreateSchema = z.object({
  manufacturerId: z.number().int().positive(),
  kitNumber: z.string().min(1),
  name: z.string().min(1),
  scale: z.string().optional(),
  category: z.string().optional(),
  difficulty: z.string().optional(),
  partCount: z.number().int().positive().optional(),
  description: z.string().optional(),
  source: z.string().optional(),
  sourceUrl: z.httpUrl().optional(),
  imageUrl: z.httpUrl().optional(),
  instructionUrl: z.httpUrl().optional(),
  barcode: z
    .string()
    .trim()
    .regex(/^(?:\d{8}|\d{12,14})$/, "EAN-8, UPC-A, EAN-13 or GTIN-14 digits")
    .optional(),
  tagNames: z.array(z.string().min(1)).optional(),
});
export const modelUpdateSchema = modelCreateSchema.partial();

// Only a URL: where it came from is checked server-side against what the
// catalog providers actually returned (CatalogProvider.ownsImageUrl).
export const modelImageImportSchema = z.object({
  url: z.httpUrl(),
});

export const tagCreateSchema = z.object({
  name: z.string().min(1),
});

export const modelPaintCreateSchema = z.object({
  paintId: z.number().int().positive(),
  usage: z.string().optional(),
  instructionRef: z.string().optional(),
  confidence: z.string().optional(),
});

export const ownedModelCreateSchema = z.object({
  modelId: z.number().int().positive(),
  owned: z.boolean().default(true),
  quantity: z.number().int().positive().default(1),
  condition: z.string().optional(),
  storageLocation: z.string().optional(),
  purchaseDate: z.string().optional(),
  purchasePrice: z.number().nonnegative().optional(),
  notes: z.string().optional(),
});
export const ownedModelUpdateSchema = partialWithoutDefaults(ownedModelCreateSchema);

export const paintInventoryCreateSchema = z.object({
  paintId: z.number().int().positive(),
  quantity: z.number().int().nonnegative().default(1),
  fillLevel: z.enum(FILL_LEVELS).default("Full"),
  status: z.string().optional(),
  storageLocation: z.string().optional(),
  purchasePrice: z.number().nonnegative().optional(),
  notes: z.string().optional(),
});
export const paintInventoryUpdateSchema = partialWithoutDefaults(paintInventoryCreateSchema);

export const projectCreateSchema = z.object({
  modelId: z.number().int().positive(),
  name: z.string().min(1),
  status: z.enum(PROJECT_STATUSES).default("Planned"),
  progressPercent: z.number().int().min(0).max(100).default(0),
  startedAt: z.string().optional(),
  completedAt: z.string().optional(),
  notes: z.string().optional(),
});
export const projectUpdateSchema = partialWithoutDefaults(projectCreateSchema).extend({
  coverPhotoId: z.number().int().positive().nullable().optional(),
});

export const projectPaintCreateSchema = z.object({
  paintId: z.number().int().positive(),
  purpose: z.enum(PAINT_PURPOSES).default("required"),
  notes: z.string().optional(),
});

export const buildLogCreateSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
});
export const buildLogUpdateSchema = buildLogCreateSchema.partial();

export const projectPhotoCreateSchema = z.object({
  caption: z.string().optional(),
});
export const projectPhotoUpdateSchema = z.object({
  caption: z.string().nullable(),
});

export const supplyCreateSchema = z.object({
  name: z.string().min(1),
  category: z.enum(SUPPLY_CATEGORIES).optional(),
  quantity: z.number().int().nonnegative().default(1),
  condition: z.string().optional(),
  storageLocation: z.string().optional(),
  purchasePrice: z.number().nonnegative().optional(),
  notes: z.string().optional(),
});
export const supplyUpdateSchema = partialWithoutDefaults(supplyCreateSchema);

export const shoppingListCreateSchema = z.object({
  paintId: z.number().int().positive().optional(),
  description: z.string().min(1),
  quantity: z.number().int().positive().default(1),
  priority: z.enum(["low", "normal", "high"]).default("normal"),
});

export const wishlistCreateSchema = z.object({
  paintId: z.number().int().positive().optional(),
  description: z.string().min(1),
  priority: z.enum(["low", "normal", "high"]).default("normal"),
  targetPrice: z.number().nonnegative().optional(),
  notes: z.string().optional(),
});
export const wishlistUpdateSchema = partialWithoutDefaults(wishlistCreateSchema);

export const settingsSchema = z.object({
  currency: z.enum(CURRENCIES),
  upcItemDbEnabled: z.boolean(),
});
export const settingsUpdateSchema = settingsSchema.partial();

export const apiTokenCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  access: z.enum(API_TOKEN_ACCESS),
  // null = never expires. A fixed set rather than any number keeps the
  // Settings choices and what the API accepts the same.
  expiresInDays: z.union([z.literal(30), z.literal(90), z.literal(365), z.null()]),
  currentPassword: z.string().min(1),
});

// ---------------------------------------------------------------------------
// Query strings for the list endpoints. Parsed with parseQuery(), which drops
// empty values first, so `?q=` still means "no filter" as it always has.
// Unknown keys are ignored. The OpenAPI spec is generated from these too.
// ---------------------------------------------------------------------------

const queryId = z.coerce.number().int().positive();
const queryBoolean = z.enum(["true", "false"]);

export const PAINTS_DEFAULT_PAGE_SIZE = 60;
export const PAINTS_MAX_PAGE_SIZE = 200;

export const paintListQuerySchema = z.object({
  q: z.string().optional().meta({ description: "Matches name or product code." }),
  manufacturerId: queryId.optional(),
  type: z.string().optional().meta({ description: "Exact paint type, e.g. Acrylic." }),
  status: z
    .enum(["all", "owned", "not_owned"])
    .optional()
    .meta({ description: "Only paints you own (or don't). Default: all." }),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(PAINTS_MAX_PAGE_SIZE)
    .optional()
    .meta({ description: `Page size. Default ${PAINTS_DEFAULT_PAGE_SIZE}.` }),
  offset: z.coerce.number().int().min(0).optional().meta({ description: "Rows to skip." }),
});

export const modelListQuerySchema = z.object({
  q: z.string().optional().meta({ description: "Matches name or kit number, any case." }),
  manufacturerId: queryId.optional(),
  scale: z.string().optional().meta({ description: "Exact scale, e.g. 1:72." }),
  category: z.string().optional(),
  tag: z.string().optional().meta({ description: "Tag name." }),
  barcode: z.string().trim().optional().meta({ description: "Exact EAN/UPC." }),
});

export const paintInventoryListQuerySchema = z.object({
  status: z.string().optional().meta({ description: "e.g. in_stock, empty, discontinued." }),
  fillLevel: z.enum(FILL_LEVELS).optional(),
});

export const projectListQuerySchema = z.object({
  status: z.enum(PROJECT_STATUSES).optional(),
});

export const supplyListQuerySchema = z.object({
  q: z.string().optional().meta({ description: "Matches name." }),
  category: z.enum(SUPPLY_CATEGORIES).optional(),
  lowStock: queryBoolean
    .optional()
    .meta({ description: "true: only supplies with a quantity of 1 or less." }),
});

export const shoppingListQuerySchema = z.object({
  purchased: queryBoolean.optional(),
});
