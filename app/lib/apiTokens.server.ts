import { createHash, randomBytes } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { desc, eq } from "drizzle-orm";
import { db } from "../db/client.server";
import { apiTokens, type API_TOKEN_ACCESS } from "../db/schema";
import { InvalidBackupArchiveError } from "./backupArchive.server";

export type ApiTokenAccess = (typeof API_TOKEN_ACCESS)[number];
export type ApiToken = typeof apiTokens.$inferSelect;

// A recognizable prefix lets people (and secret scanners) spot a leaked
// token in code or logs. 32 random bytes is far beyond guessing range, which
// is also why a plain SHA-256 is enough to store it: slow hashing only
// matters for secrets people choose themselves, like passwords.
const TOKEN_PREFIX = "mwm_";
const TOKEN_PATTERN = /^mwm_[A-Za-z0-9_-]{43}$/;

// Same idea as GitLab: "last used" is shown to a human at minute-ish
// precision, so writing it on every request would only add database writes.
const LAST_USED_RESOLUTION_MS = 10 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createApiToken(input: {
  name: string;
  access: ApiTokenAccess;
  expiresInDays: number | null;
}): { token: string; row: ApiToken } {
  const token = TOKEN_PREFIX + randomBytes(32).toString("base64url");
  const row = db
    .insert(apiTokens)
    .values({
      name: input.name,
      tokenHash: hashToken(token),
      lastFour: token.slice(-4),
      access: input.access,
      expiresAt:
        input.expiresInDays === null
          ? null
          : new Date(Date.now() + input.expiresInDays * DAY_MS).toISOString(),
    })
    .returning()
    .get();
  return { token, row };
}

/** Whether an `Authorization` header is trying to use one of this app's
 * tokens at all — as opposed to, say, a reverse proxy's own credentials.
 * Says nothing about whether the token is valid. */
export function isApiTokenHeader(authorization: string): boolean {
  return /^Bearer[ ]+mwm_/i.test(authorization);
}

/** The token row for an `Authorization` header value, or null for anything
 * that isn't a live token — malformed, unknown, revoked and expired all look
 * the same to the caller, so a failed attempt reveals nothing about why. */
export function authenticateBearer(authorization: string): ApiToken | null {
  // The scheme name is case-insensitive (RFC 7235); the token itself is not.
  const match = /^Bearer[ ]+(\S+)[ ]*$/i.exec(authorization);
  const token = match?.[1];
  if (!token || !TOKEN_PATTERN.test(token)) {
    return null;
  }
  // Looked up by hash rather than compared in JS, so there's no
  // secret-dependent string comparison to time: an attacker can't steer
  // what a SHA-256 output looks like.
  const row = db
    .select()
    .from(apiTokens)
    .where(eq(apiTokens.tokenHash, hashToken(token)))
    .get();
  if (!row) {
    return null;
  }
  const now = Date.now();
  if (row.expiresAt !== null && now >= Date.parse(row.expiresAt)) {
    return null;
  }
  if (row.lastUsedAt === null || now - Date.parse(row.lastUsedAt) >= LAST_USED_RESOLUTION_MS) {
    db.update(apiTokens)
      .set({ lastUsedAt: new Date(now).toISOString() })
      .where(eq(apiTokens.id, row.id))
      .run();
  }
  return row;
}

/** Everything the Settings list shows — never the hash. */
export function listApiTokens() {
  return db
    .select({
      id: apiTokens.id,
      name: apiTokens.name,
      lastFour: apiTokens.lastFour,
      access: apiTokens.access,
      expiresAt: apiTokens.expiresAt,
      lastUsedAt: apiTokens.lastUsedAt,
      createdAt: apiTokens.createdAt,
    })
    .from(apiTokens)
    .orderBy(desc(apiTokens.createdAt), desc(apiTokens.id))
    .all();
}

export function revokeApiToken(id: number): boolean {
  return db.delete(apiTokens).where(eq(apiTokens.id, id)).run().changes > 0;
}

function quoteIdentifier(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

// The archive may have been uploaded, so its database is treated as hostile:
// SQLite table names are case-insensitive (`API_TOKENS` is the same table),
// and a trigger could quietly put deleted rows back. The final count is what
// actually guarantees the table ends up empty.
function clearTokenTable(staged: Database.Database, fileName: string): void {
  const table = staged
    .prepare<[], { name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND lower(name) = 'api_tokens'",
    )
    .get();
  if (!table) {
    return;
  }
  const triggers = staged
    .prepare<[], { name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'trigger' AND lower(tbl_name) = 'api_tokens'",
    )
    .all();
  for (const trigger of triggers) {
    staged.exec(`DROP TRIGGER ${quoteIdentifier(trigger.name)}`);
  }
  staged.exec(`DELETE FROM ${quoteIdentifier(table.name)}`);
  const remaining = staged
    .prepare<[], { n: number }>(`SELECT count(*) AS n FROM ${quoteIdentifier(table.name)}`)
    .get();
  if (remaining?.n !== 0) {
    throw new InvalidBackupArchiveError(
      `Couldn't remove the API tokens from ${fileName} in this backup, so it wasn't restored.`,
    );
  }
}

/**
 * Removes every token from a restored database before it goes live.
 * Restoring swaps in the whole database file, token table included, so
 * without this a token revoked since the backup was made would work again —
 * or an uploaded archive could bring tokens of its own. Every SQLite file in
 * the staged database folder is cleared, not just the expected name, so the
 * rule doesn't depend on which file the app ends up opening.
 */
export function clearApiTokensInStagedDatabase(databaseDir: string): void {
  if (!existsSync(databaseDir)) {
    return;
  }
  for (const name of readdirSync(databaseDir)) {
    // Side files belong to their main database and are applied through it.
    if (/-(?:wal|shm|journal)$/.test(name)) {
      continue;
    }
    const path = join(databaseDir, name);
    if (!statSync(path).isFile()) {
      continue;
    }
    const staged = new Database(path, { fileMustExist: true });
    try {
      clearTokenTable(staged, name);
    } catch (err) {
      // Not a database at all (a stray file in the archive) — nothing to clear.
      if ((err as { code?: string }).code !== "SQLITE_NOTADB") {
        throw err;
      }
    } finally {
      staged.close();
    }
  }
}
