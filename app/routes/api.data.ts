import type { MiddlewareFunction } from "react-router";
import { authenticateBearer, isApiTokenHeader } from "../lib/apiTokens.server";
import { isSessionAuthenticated } from "../lib/session.server";

// HEAD is answered by the GET loader, so it's a read too.
const READ_METHODS = new Set(["GET", "HEAD"]);

function bearerError(status: 401 | 403, error: "invalid_token" | "insufficient_scope") {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      "Content-Type": "application/json",
      // RFC 6750 §3: tells the client the failure is about its token, and which kind.
      "WWW-Authenticate": `Bearer error="${error}"`,
    },
  });
}

/**
 * Pathless layout route for the data API — see routes.ts. Same role as
 * api.protected.ts, but a child route here also accepts an API token
 * (`Authorization: Bearer …`) in place of the session cookie. Which routes
 * a token can reach is therefore decided by where they sit in routes.ts,
 * not by a list kept somewhere else.
 *
 * A request that carries one of our tokens (`Bearer mwm_…`) is judged on
 * the token alone and never falls back to the cookie: a tool with a bad
 * token should get a clear 401, not quietly ride on whatever browser session
 * is around. Any other Authorization header is ignored rather than rejected,
 * because a reverse proxy with its own login (HTTP Basic auth, oauth2-proxy)
 * forwards one on every browser request, and treating that as a failed token
 * would lock the app's own pages out. Ignoring it is safe: the request then
 * still needs a valid session cookie. Tokens are only read from the header —
 * a token in the URL would end up in access logs and browser history.
 */
export const middleware: MiddlewareFunction[] = [
  async ({ request }) => {
    const authorization = request.headers.get("Authorization");
    if (authorization !== null && isApiTokenHeader(authorization)) {
      const token = authenticateBearer(authorization);
      if (!token) {
        throw bearerError(401, "invalid_token");
      }
      if (token.access === "read" && !READ_METHODS.has(request.method)) {
        throw bearerError(403, "insufficient_scope");
      }
      return;
    }

    const authenticated = await isSessionAuthenticated(request.headers.get("Cookie"));
    if (!authenticated) {
      throw new Response(JSON.stringify({ error: "unauthenticated" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }
  },
];
