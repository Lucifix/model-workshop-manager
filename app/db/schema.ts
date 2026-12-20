import { sql } from "drizzle-orm";
import {
  sqliteTable,
  text,
  integer,
  real,
  primaryKey,
  index,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

const timestamps = {
  createdAt: text("created_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
};

// ---------------------------------------------------------------------------
// CATALOG DATA — global, shared facts about products. Never contains "I own
// this" or "I built this" information (that lives in the inventory/builds
// tables below).
// ---------------------------------------------------------------------------

export const manufacturers = sqliteTable("manufacturers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  website: text("website"),
  logoUrl: text("logo_url"),
  ...timestamps,
});

/** Paint type enum values (documented, not DB-enforced, to keep SQLite simple) */
export const PAINT_TYPES = [
  "Acrylic",
  "Enamel",
  "Lacquer",
  "Primer",
  "Wash",
  "Panel Liner",
  "Metallic",
  "Weathering",
  "Other",
] as const;

export const paints = sqliteTable(
  "paints",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    manufacturerId: integer("manufacturer_id")
      .notNull()
      .references(() => manufacturers.id),
    productCode: text("product_code").notNull(),
    name: text("name").notNull(),
    type: text("type").notNull(), // one of PAINT_TYPES
    finish: text("finish"), // e.g. Matt, Gloss, Satin
    sizeMl: real("size_ml"),
    colorHex: text("color_hex"),
    colorFamily: text("color_family"),
    notes: text("notes"),
    source: text("source").notNull().default("manual"),
    sourceUrl: text("source_url"),
    importedAt: text("imported_at"), // When this record was imported from external source
    lastSyncedAt: text("last_synced_at"), // Last time this record was synced with external source
    ...timestamps,
  },
  (table) => ({
    manufacturerIdx: index("paints_manufacturer_id_idx").on(table.manufacturerId),
  }),
);

export const models = sqliteTable(
  "models",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    manufacturerId: integer("manufacturer_id")
      .notNull()
      .references(() => manufacturers.id),
    kitNumber: text("kit_number").notNull(),
    name: text("name").notNull(),
    scale: text("scale"), // e.g. "1:200"
    category: text("category"), // e.g. Ship, Aircraft, Armor, Car
    difficulty: text("difficulty"),
    partCount: integer("part_count"),
    description: text("description"),
    source: text("source").notNull().default("manual"),
    sourceUrl: text("source_url"),
    imageUrl: text("image_url"),
    instructionUrl: text("instruction_url"),
    // EAN/UPC off the box. Nullable: most existing kits were added without one,
    // and several reseller barcodes can map to the same kit, so it's a lookup
    // hint (scan -> "you already have this"), not a unique key.
    barcode: text("barcode"),
    importedAt: text("imported_at"), // When this record was imported from external source
    lastSyncedAt: text("last_synced_at"), // Last time this record was synced with external source
    ...timestamps,
  },
  (table) => ({
    barcodeIdx: index("models_barcode_idx").on(table.barcode),
  }),
);

/** Which paints a given model's instructions call for. Still catalog data. */
export const modelPaints = sqliteTable(
  "model_paints",
  {
    modelId: integer("model_id")
      .notNull()
      .references(() => models.id, { onDelete: "cascade" }),
    paintId: integer("paint_id")
      .notNull()
      .references(() => paints.id),
    usage: text("usage"), // e.g. "Hull", "Deck", "Weathering wash"
    instructionRef: text("instruction_ref"), // e.g. page/step number
    confidence: text("confidence"), // e.g. "official", "community", "guess"
    source: text("source").notNull().default("manual"),
    ...timestamps,
  },
  (t) => ({
    pk: primaryKey({ columns: [t.modelId, t.paintId] }),
  }),
);

/** Free-form multi-tag layer for models (Gunpla, diorama, 40k, historical, …) —
 * additive alongside the single-value `category` column, not a replacement. */
export const tags = sqliteTable("tags", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
});

export const modelTags = sqliteTable(
  "model_tags",
  {
    modelId: integer("model_id")
      .notNull()
      .references(() => models.id, { onDelete: "cascade" }),
    tagId: integer("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.modelId, t.tagId] }),
  }),
);

// ---------------------------------------------------------------------------
// MY INVENTORY — physical ownership only. No build/progress fields live here.
// ---------------------------------------------------------------------------

export const ownedModels = sqliteTable("owned_models", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  modelId: integer("model_id")
    .notNull()
    .references(() => models.id),
  owned: integer("owned", { mode: "boolean" }).notNull().default(true),
  quantity: integer("quantity").notNull().default(1),
  condition: text("condition"), // e.g. "unbuilt", "built", "damaged"
  storageLocation: text("storage_location"),
  purchaseDate: text("purchase_date"),
  purchasePrice: real("purchase_price"),
  notes: text("notes"),
  ...timestamps,
});

export const FILL_LEVELS = ["Full", "Mostly Full", "Half", "Low", "Empty"] as const;

export const paintInventory = sqliteTable(
  "paint_inventory",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    paintId: integer("paint_id")
      .notNull()
      .references(() => paints.id),
    quantity: integer("quantity").notNull().default(1),
    fillLevel: text("fill_level").notNull().default("Full"), // one of FILL_LEVELS
    status: text("status").notNull().default("in_stock"), // in_stock | empty | discontinued
    storageLocation: text("storage_location"),
    purchasePrice: real("purchase_price"),
    notes: text("notes"),
    ...timestamps,
  },
  (table) => ({
    paintIdx: index("paint_inventory_paint_id_idx").on(table.paintId),
  }),
);

/** Supply category enum values (documented, not DB-enforced, to keep SQLite simple) */
export const SUPPLY_CATEGORIES = [
  "brush",
  "knife",
  "cement",
  "tape",
  "airbrush",
  "putty",
  "sandpaper",
  "other",
] as const;

/** Generic tools/supplies inventory — brushes, cement, tape, airbrush gear, etc. */
export const supplies = sqliteTable("supplies", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  category: text("category"), // one of SUPPLY_CATEGORIES
  quantity: integer("quantity").notNull().default(1),
  condition: text("condition"),
  storageLocation: text("storage_location"),
  purchasePrice: real("purchase_price"),
  notes: text("notes"),
  ...timestamps,
});

// ---------------------------------------------------------------------------
// MY BUILDS — a project always references a catalog model; build state lives
// exclusively here, never on `models`.
// ---------------------------------------------------------------------------

export const PROJECT_STATUSES = [
  "Planned",
  "In Progress",
  "On Hold",
  "Completed",
  "Abandoned",
] as const;

export const projects = sqliteTable("projects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  modelId: integer("model_id")
    .notNull()
    .references(() => models.id),
  name: text("name").notNull(),
  status: text("status").notNull().default("Planned"), // one of PROJECT_STATUSES
  progressPercent: integer("progress_percent").notNull().default(0),
  startedAt: text("started_at"),
  completedAt: text("completed_at"),
  notes: text("notes"),
  coverPhotoId: integer("cover_photo_id").references((): AnySQLiteColumn => projectPhotos.id, {
    onDelete: "set null",
  }),
  ...timestamps,
});

export const PAINT_PURPOSES = [
  "required",
  "optional",
  "weathering",
  "already_substituted",
] as const;

export const projectPaints = sqliteTable(
  "project_paints",
  {
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    paintId: integer("paint_id")
      .notNull()
      .references(() => paints.id),
    purpose: text("purpose").notNull().default("required"), // one of PAINT_PURPOSES
    notes: text("notes"),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.projectId, t.paintId] }),
  }),
);

export const buildLogEntries = sqliteTable("build_log_entries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
  title: text("title").notNull(),
  description: text("description"),
});

export const projectPhotos = sqliteTable("project_photos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(), // path relative to /data/uploads/projects/{id}/
  originalFilename: text("original_filename"),
  caption: text("caption"),
  takenAt: text("taken_at"),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
});

// ---------------------------------------------------------------------------
// CROSS-CUTTING
// ---------------------------------------------------------------------------

/** Aspirational "want, not buying yet" list — distinct from shoppingListItems'
 * "buying soon" semantics. moveWishlistItemToShoppingList (routes/wishlist.ts)
 * is the bridge between the two. */
export const wishlistItems = sqliteTable("wishlist_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  paintId: integer("paint_id").references(() => paints.id), // nullable: may be a generic item
  description: text("description").notNull(),
  priority: text("priority").notNull().default("normal"), // low | normal | high
  targetPrice: real("target_price"),
  notes: text("notes"),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
});

export const shoppingListItems = sqliteTable("shopping_list_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  paintId: integer("paint_id").references(() => paints.id), // nullable: may be a generic supply
  description: text("description").notNull(),
  quantity: integer("quantity").notNull().default(1),
  priority: text("priority").notNull().default("normal"), // low | normal | high
  purchased: integer("purchased", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
  purchasedAt: text("purchased_at"),
});

/** ISO 4217 codes offered in the currency picker — display formatting only,
 * see appSettings below. Not exhaustive, just the commonly-needed set. */
export const CURRENCIES = [
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "CAD",
  "AUD",
  "CHF",
  "CNY",
  "SEK",
  "NOK",
  "DKK",
  "NZD",
  "PLN",
  "BRL",
  "MXN",
  "INR",
  "KRW",
  "SGD",
  "HKD",
  "ZAR",
] as const;

/** Single-row app-wide config (this is a single-user app — no per-user
 * settings table). Row id is always 1; see routes/settings.ts. */
export const appSettings = sqliteTable("app_settings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  currency: text("currency").notNull().default("USD"), // one of CURRENCIES
  // Effective value is this OR'd with UPCITEMDB_ENABLED=true (see
  // providers/upcItemDbProvider.ts) so deployments that already set the env
  // var keep working after upgrading without needing to touch Settings.
  upcItemDbEnabled: integer("upc_item_db_enabled", { mode: "boolean" }).notNull().default(false),
  ...timestamps,
});

/** Raw responses from external catalog providers (UPCitemdb), keyed by the
 * query that produced them. The free tier allows ~100 calls/day, so repeat
 * scans and re-searches must be served from here; storing the raw payload
 * (not the parsed result) means parser improvements apply to cached rows too. */
export const catalogLookupCache = sqliteTable(
  "catalog_lookup_cache",
  {
    provider: text("provider").notNull(),
    queryKey: text("query_key").notNull(),
    response: text("response").notNull(), // JSON
    fetchedAt: text("fetched_at")
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.provider, t.queryKey] }),
  }),
);

/** Single-row login credential (this is a single-user app — no users table).
 * Row id is always 1; see lib/credentials.server.ts. Absent entirely on a
 * fresh install until setup completes — see routes/api.auth.setup.ts. */
export const authCredential = sqliteTable("auth_credential", {
  id: integer("id").primaryKey().default(1),
  username: text("username").notNull(),
  passwordHash: text("password_hash").notNull(),
  // Copied into the session cookie at login/setup and re-checked on every
  // request (see session.server.ts) — bumping this is what makes changing
  // your password sign out every other existing session, with no session
  // table to store or prune.
  passwordChangedAt: text("password_changed_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
  ...timestamps,
});

export const API_TOKEN_ACCESS = ["read", "write"] as const;

/** Bearer tokens for outside tools — see lib/apiTokens.server.ts. Only a
 * SHA-256 hash of each token is stored; the token itself is shown once at
 * creation and never again. Revoking deletes the row. */
export const apiTokens = sqliteTable("api_tokens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  // Lets the Settings list tell tokens apart without storing anything that
  // would help reconstruct one.
  lastFour: text("last_four").notNull(),
  access: text("access", { enum: API_TOKEN_ACCESS }).notNull(),
  expiresAt: text("expires_at"),
  lastUsedAt: text("last_used_at"),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
});
