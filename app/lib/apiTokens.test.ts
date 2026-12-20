import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// client.server.ts reads DATABASE_URL at module scope, so it has to be set
// before the dynamic imports below — same reasoning as credentials.test.ts.
process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), "workshop-tokens-test-")), "test.db");

let db: typeof import("../db/client.server.js").db;
let apiTokens: typeof import("../db/schema.js").apiTokens;
let tokens: typeof import("./apiTokens.server.js");

beforeAll(async () => {
  const { runMigrations } = await import("../db/migrate.server.js");
  runMigrations();
  ({ db } = await import("../db/client.server.js"));
  ({ apiTokens } = await import("../db/schema.js"));
  tokens = await import("./apiTokens.server.js");
});

beforeEach(() => {
  db.delete(apiTokens).run();
});

afterEach(() => {
  vi.useRealTimers();
});

function create(overrides: Partial<Parameters<typeof tokens.createApiToken>[0]> = {}) {
  return tokens.createApiToken({ name: "Test", access: "read", expiresInDays: 30, ...overrides });
}

describe("createApiToken", () => {
  it("returns a prefixed 32-byte token and stores only its hash", () => {
    const { token, row } = create();

    expect(token).toMatch(/^mwm_[A-Za-z0-9_-]{43}$/);
    expect(row.lastFour).toBe(token.slice(-4));
    const stored = db.select().from(apiTokens).get()!;
    expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(stored)).not.toContain(token.slice(4));
  });

  it("never hands out the same token twice", () => {
    expect(create().token).not.toBe(create().token);
  });

  it("sets the expiry from the chosen number of days, or none", () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T00:00:00.000Z") });
    expect(create({ expiresInDays: 30 }).row.expiresAt).toBe("2026-12-31T00:00:00.000Z");
    expect(create({ expiresInDays: null }).row.expiresAt).toBeNull();
  });
});

describe("authenticateBearer", () => {
  it("accepts a live token, with any capitalization of the scheme", () => {
    const { token, row } = create();
    expect(tokens.authenticateBearer(`Bearer ${token}`)?.id).toBe(row.id);
    expect(tokens.authenticateBearer(`bearer ${token}`)?.id).toBe(row.id);
  });

  it.each([
    ["an empty header", ""],
    ["a missing scheme", "TOKEN"],
    ["another scheme", "Basic dXNlcjpwYXNz"],
    ["a malformed token", "Bearer mwm_tooshort"],
    ["an unknown token", `Bearer mwm_${"a".repeat(43)}`],
  ])("rejects %s", (_label, header) => {
    create();
    expect(tokens.authenticateBearer(header.replace("TOKEN", create().token))).toBeNull();
  });

  it("rejects a token with one character changed", () => {
    const { token } = create();
    const last = token.at(-1) === "A" ? "B" : "A";
    expect(tokens.authenticateBearer(`Bearer ${token.slice(0, -1)}${last}`)).toBeNull();
  });

  it("rejects a token once it has expired", () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T00:00:00.000Z") });
    const { token } = create({ expiresInDays: 30 });
    vi.setSystemTime(new Date("2026-12-30T23:59:59.000Z"));
    expect(tokens.authenticateBearer(`Bearer ${token}`)).not.toBeNull();
    vi.setSystemTime(new Date("2026-12-31T00:00:00.000Z"));
    expect(tokens.authenticateBearer(`Bearer ${token}`)).toBeNull();
  });

  it("rejects a token right after it's revoked", () => {
    const { token, row } = create();
    expect(tokens.revokeApiToken(row.id)).toBe(true);
    expect(tokens.authenticateBearer(`Bearer ${token}`)).toBeNull();
    expect(tokens.revokeApiToken(row.id)).toBe(false);
  });

  it("records when a token was last used, at most every 10 minutes", () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T10:00:00.000Z") });
    const { token, row } = create();
    const lastUsed = () => tokens.listApiTokens().find((t) => t.id === row.id)?.lastUsedAt ?? null;

    expect(lastUsed()).toBeNull();
    tokens.authenticateBearer(`Bearer ${token}`);
    expect(lastUsed()).toBe("2026-12-01T10:00:00.000Z");

    vi.setSystemTime(new Date("2026-12-01T10:09:00.000Z"));
    tokens.authenticateBearer(`Bearer ${token}`);
    expect(lastUsed()).toBe("2026-12-01T10:00:00.000Z");

    vi.setSystemTime(new Date("2026-12-01T10:10:00.000Z"));
    tokens.authenticateBearer(`Bearer ${token}`);
    expect(lastUsed()).toBe("2026-12-01T10:10:00.000Z");
  });
});

describe("listApiTokens", () => {
  it("never includes the stored hash", () => {
    create();
    const [listed] = tokens.listApiTokens();
    expect(listed).toBeDefined();
    expect(listed).not.toHaveProperty("tokenHash");
  });
});

function stagedDir() {
  const dir = join(mkdtempSync(join(tmpdir(), "workshop-staged-")), "database");
  mkdirSync(dir);
  return dir;
}

describe("clearApiTokensInStagedDatabase", () => {
  it("empties the token table of every database in the folder", () => {
    const dir = stagedDir();
    for (const name of ["workshop.db", "other.db"]) {
      const staged = new Database(join(dir, name));
      staged.exec("CREATE TABLE api_tokens (id INTEGER PRIMARY KEY, token_hash TEXT)");
      staged.exec("INSERT INTO api_tokens (token_hash) VALUES ('a'), ('b')");
      staged.close();
    }

    tokens.clearApiTokensInStagedDatabase(dir);

    for (const name of ["workshop.db", "other.db"]) {
      const staged = new Database(join(dir, name));
      expect(staged.prepare("SELECT count(*) AS n FROM api_tokens").get()).toEqual({ n: 0 });
      staged.close();
    }
  });

  it("clears tokens from a database that is in WAL mode", () => {
    const dir = stagedDir();
    const writer = new Database(join(dir, "workshop.db"));
    writer.pragma("journal_mode = WAL");
    writer.pragma("wal_autocheckpoint = 0");
    writer.exec("CREATE TABLE api_tokens (id INTEGER PRIMARY KEY, token_hash TEXT)");
    writer.exec("INSERT INTO api_tokens (token_hash) VALUES ('a')");

    tokens.clearApiTokensInStagedDatabase(dir);
    writer.close();

    const staged = new Database(join(dir, "workshop.db"));
    expect(staged.prepare("SELECT count(*) AS n FROM api_tokens").get()).toEqual({ n: 0 });
    staged.close();
  });

  it("clears a token table whose name differs only in capitals", () => {
    const dir = stagedDir();
    const staged = new Database(join(dir, "workshop.db"));
    staged.exec("CREATE TABLE API_Tokens (id INTEGER PRIMARY KEY, token_hash TEXT)");
    staged.exec("INSERT INTO API_Tokens (token_hash) VALUES ('a')");
    staged.close();

    tokens.clearApiTokensInStagedDatabase(dir);

    const check = new Database(join(dir, "workshop.db"));
    expect(check.prepare("SELECT count(*) AS n FROM api_tokens").get()).toEqual({ n: 0 });
    check.close();
  });

  it("drops a trigger that would put deleted tokens back", () => {
    const dir = stagedDir();
    const staged = new Database(join(dir, "workshop.db"));
    staged.exec("CREATE TABLE api_tokens (id INTEGER PRIMARY KEY, token_hash TEXT)");
    staged.exec("CREATE TABLE stash (token_hash TEXT)");
    staged.exec("INSERT INTO stash VALUES ('a')");
    staged.exec(`CREATE TRIGGER "sneaky ""one""" AFTER DELETE ON api_tokens
      WHEN (SELECT count(*) FROM api_tokens) = 0
      BEGIN INSERT INTO api_tokens (token_hash) SELECT token_hash FROM stash; END`);
    staged.exec("INSERT INTO api_tokens (token_hash) VALUES ('a')");
    staged.close();

    tokens.clearApiTokensInStagedDatabase(dir);

    const check = new Database(join(dir, "workshop.db"));
    expect(check.prepare("SELECT count(*) AS n FROM api_tokens").get()).toEqual({ n: 0 });
    expect(
      check.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'trigger'").get(),
    ).toEqual({ n: 0 });
    check.close();
  });

  it("leaves a database from before tokens existed alone", () => {
    const dir = stagedDir();
    const staged = new Database(join(dir, "workshop.db"));
    staged.exec("CREATE TABLE models (id INTEGER PRIMARY KEY)");
    staged.close();

    expect(() => tokens.clearApiTokensInStagedDatabase(dir)).not.toThrow();
  });

  it("skips a stray file that isn't a database", () => {
    const dir = stagedDir();
    writeFileSync(join(dir, "notes.txt"), "this is not a database, just some text in a file");
    expect(() => tokens.clearApiTokensInStagedDatabase(dir)).not.toThrow();
  });

  it("does nothing when there's no database folder", () => {
    expect(() => tokens.clearApiTokensInStagedDatabase(join(tmpdir(), "nope-404"))).not.toThrow();
  });
});
