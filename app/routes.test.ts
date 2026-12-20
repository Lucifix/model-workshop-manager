import type { RouteConfigEntry } from "@react-router/dev/routes";
import { describe, expect, it } from "vitest";
import routes from "./routes.js";
import { middleware as protectedMiddleware } from "./routes/api.protected.js";
import { middleware as dataMiddleware } from "./routes/api.data.js";

// Login-only routes (session cookie) and data routes (session cookie or API
// token). Both enforce auth; they differ only in whether a token gets in.
const PROTECTED_LAYOUT_FILE = "routes/api.protected.ts";
const DATA_LAYOUT_FILE = "routes/api.data.ts";
const GUARDED_LAYOUT_FILES = new Set([PROTECTED_LAYOUT_FILE, DATA_LAYOUT_FILE]);

// The exhaustive list of API paths allowed to skip auth — anything else
// under api/* must be nested under one of the guarded layouts. Keep this in sync
// with routes.ts's "Public API routes" section; a mismatch fails the test
// below rather than silently shipping an unauthenticated route.
const PUBLIC_API_PATHS = new Set(["api/health", "api/auth/login", "api/auth/me", "api/auth/setup"]);

function collectApiRoutes(
  entries: RouteConfigEntry[],
  guardedBy: string | null,
): { path: string; protected: boolean; layout: string | null }[] {
  return entries.flatMap((entry) => {
    const layout = GUARDED_LAYOUT_FILES.has(entry.file) ? entry.file : guardedBy;
    const self = entry.path?.startsWith("api/")
      ? [{ path: entry.path, protected: layout !== null, layout }]
      : [];
    const children = entry.children ? collectApiRoutes(entry.children, layout) : [];
    return [...self, ...children];
  });
}

describe("API route auth coverage", () => {
  const apiRoutes = collectApiRoutes(routes, null);

  it("finds more than a handful of API routes (sanity check the walk works)", () => {
    expect(apiRoutes.length).toBeGreaterThan(30);
  });

  it("nests every API route under a guarded layout, except the declared public ones", () => {
    for (const { path, protected: isProtected } of apiRoutes) {
      const shouldBePublic = PUBLIC_API_PATHS.has(path);
      expect(isProtected, `expected "${path}" to be protected`).toBe(!shouldBePublic);
    }
  });

  it("doesn't declare a public path that no longer exists as a route", () => {
    const allPaths = new Set(apiRoutes.map((r) => r.path));
    for (const publicPath of PUBLIC_API_PATHS) {
      expect(allPaths.has(publicPath), `"${publicPath}" is not a route in routes.ts`).toBe(true);
    }
  });

  it("keeps both guarded layouts' middleware non-empty", () => {
    // A layout with no middleware would make every route above pass this
    // whole test suite while enforcing nothing at runtime.
    expect(protectedMiddleware.length).toBeGreaterThan(0);
    expect(dataMiddleware.length).toBeGreaterThan(0);
  });

  // A token must never reach account or token management (it could mint
  // more tokens or change the password), backups, settings, the barcode
  // service's quota, or anything that writes files to disk.
  it("keeps sensitive routes out of reach of API tokens", () => {
    const sensitive =
      /^api\/(auth|backup|settings|catalog)(\/|$)|\/(image|instructions|photos)(\/|$)/;
    const tokenReachable = apiRoutes.filter((r) => r.layout === DATA_LAYOUT_FILE);
    expect(tokenReachable.length).toBeGreaterThan(20);
    expect(tokenReachable.filter((r) => sensitive.test(r.path)).map((r) => r.path)).toEqual([]);
  });

  it("keeps token management in the login-only group", () => {
    for (const path of ["api/auth/tokens", "api/auth/tokens/:id"]) {
      expect(apiRoutes.find((r) => r.path === path)?.layout).toBe(PROTECTED_LAYOUT_FILE);
    }
  });
});
