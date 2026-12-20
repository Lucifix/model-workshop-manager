# Agent notes for Model Workshop Manager

Self-hosted model-kit inventory app: a single React Router v8 (framework
mode) app — React + TypeScript UI and API resource routes in one Node/Express
process → Drizzle ORM → SQLite, behind Docker Compose. Single-user,
LAN/VPN-only by design (see README "Security"). Full feature list and Docker
quick start are in [README.md](README.md) — don't duplicate that here, read
it first.

## Layout

One app, one root `package.json`, one dev server:

- `app/routes/ui.*.tsx` — thin wrappers around the page components in
  `app/pages/` (Dashboard, Models, Paints, Projects, …). No loaders — data
  fetching stays client-side via TanStack Query (`app/api/client.ts`), same
  as before the migration.
- `app/routes/api.*.ts` — API **resource routes** (a `loader` for GET, an
  `action` for POST/PATCH/DELETE/PUT — no UI component). These are a
  near-1:1 port of the old Fastify route handlers; each still returns a
  `Response` directly.
- `app/db/` — Drizzle schema + migrations (unchanged from the old backend).
- `app/lib/*.server.ts`, `app/providers/`, `app/scripts/` — server-only
  helpers. The `.server.ts` suffix is enforced by the React Router Vite
  plugin: importing one from client-reachable code fails the build loudly
  instead of silently leaking server code into the browser bundle.
- `server/app.ts` — the custom Express app: global auth guard, login rate
  limiter, `/uploads` static serving, then the React Router request handler.
  `server.js` is the dev/prod entrypoint (Vite middleware in dev, the built
  server bundle in prod).

```bash
npm install
npm run db:migrate && npm run db:seed   # first time only; db:seed is optional
npm run dev                              # :3000 — one process, UI + API
```

No env vars are required. The cookie-signing key comes from `SESSION_SECRET`
if set, otherwise it's generated once into `$DATA_DIR/session-secret` (see
`app/lib/sessionSecret.server.ts`). The login itself lives in the database (one row, created
via a first-run setup screen or migrated in from `AUTH_USERNAME`/
`AUTH_PASSWORD` if those are set — see `app/lib/credentials.server.ts`), not
in env vars. `npm run dev` uses `node --env-file-if-exists=.env`.

**Node 22+ is required** (`.nvmrc`) — `better-sqlite3` needs a matching native
build, and older Node versions fail _silently_ rather than erroring.

## Commands

- Tests: `npm test` (vitest). Coverage: `npm run test:coverage` (adds the
  `@vitest/coverage-v8` provider; writes an HTML report + `coverage-summary.json`
  to `coverage/`, gitignored). CI posts the coverage totals to the workflow
  run's Job Summary and uploads the HTML report as a build artifact.
  End-to-end smoke tests live under `e2e/` and run with `npm run test:e2e`
  (Playwright, against `npm run dev` with a disposable sqlite DB — see
  [playwright.config.ts](playwright.config.ts)). They need browsers
  installed once via `npx playwright install chromium`; CI
  (`.github/workflows/e2e.yml`) handles that itself.
- OpenAPI: `npm run openapi` rewrites `docs/openapi.json` (see Conventions).
- Build: `npm run build` (`react-router build` — emits `build/client` and
  `build/server`). Typecheck: `npm run typecheck` (`react-router typegen`
  then `tsc -b`).
- DB schema changes: edit `app/db/schema.ts`, then `npm run db:generate`
  (drizzle-kit) to create a migration under `app/db/migrations/`, then
  `npm run db:migrate` to apply it. Don't hand-edit generated migration SQL
  or the `meta/` snapshots.
- Lint/format is [oxlint](https://oxc.rs/docs/guide/usage/linter) +
  [oxfmt](https://oxc.rs/docs/guide/usage/formatter.html), configured at the
  repo root (`.oxlintrc.json`, `.oxfmtrc.json`): `npm run lint` /
  `npm run lint:fix` / `npm run fmt` / `npm run fmt:check`. A pre-commit hook
  (husky + lint-staged) runs `oxfmt` and `oxlint` on staged files
  automatically. GitHub Actions CI (`.github/workflows/ci.yml`) also runs
  lint, format check, typecheck, build, and tests on every PR.

## Conventions

- **Pluggable providers, not hardcoded integrations.** Any external/optional
  data source follows the `CatalogProvider` pattern in
  [app/providers/types.ts](app/providers/types.ts): a small interface, one
  file per provider, self-reported `enabled` from its own env flag,
  registered in a `Record<string, Provider>` in
  [app/lib/catalogProviders.server.ts](app/lib/catalogProviders.server.ts)
  (see [app/providers/upcItemDbProvider.ts](app/providers/upcItemDbProvider.ts)
  for a worked example). Route handlers should depend only on the interface,
  never a concrete provider. Follow this shape for any new pluggable or
  optional-integration feature, AI-related or not.
- **Request validation**: parse bodies with `parseBody(schema, await readJson(request))`
  and query strings with `parseQuery()`, both in
  [app/lib/validate.server.ts](app/lib/validate.server.ts), not ad hoc checks.
  An action answers only the methods it handles and returns
  `methodNotAllowed([...])` for the rest; an action-only route also exports a
  `loader` that does the same, so a GET is a 405 too. A body field that points
  at another row goes through `requireReference()`
  ([app/lib/references.server.ts](app/lib/references.server.ts)), so a bad id
  is a 400 rather than a foreign-key 500.
- **The data API has an OpenAPI spec.** Every route in the token group
  (`api.data.ts`, below) is listed in
  [app/lib/openapi.server.ts](app/lib/openapi.server.ts), with response shapes in
  [app/lib/apiResponses.server.ts](app/lib/apiResponses.server.ts). Adding or
  changing one of those routes means updating that list, adding a call to
  [app/lib/openapi.contract.test.ts](app/lib/openapi.contract.test.ts), and
  running `npm run openapi` to rewrite the committed
  [docs/openapi.json](docs/openapi.json). The contract test fails if a route,
  method, status code or response field is missing from the spec, or if the
  committed file is stale. A breaking change to these routes goes in the
  changelog.
- **Auth is default-deny.** Every `/api/*` route in
  [app/routes.ts](app/routes.ts) is nested under one of two guarded layouts,
  except the four public ones (health, login, me, setup):
  [app/routes/api.protected.ts](app/routes/api.protected.ts) (browser
  session only) or [app/routes/api.data.ts](app/routes/api.data.ts) (session
  _or_ an API token, see [app/lib/apiTokens.server.ts](app/lib/apiTokens.server.ts)).
  Put a new route in the session-only group by default; moving it to the
  token group is a deliberate choice, and account, token, backup, settings,
  catalog-lookup and file-upload routes must stay out of it.
  [app/routes.test.ts](app/routes.test.ts) enforces both rules. `/uploads/*`
  is served outside React Router and has its own session check in
  [server/app.ts](server/app.ts). (UI routes are not server-gated —
  `app/root.tsx`'s client-side auth check decides whether to render the app
  or the login screen.)
- **Comments explain _why_, not _what_.** The existing code has no docstrings
  and few comments; the ones present exist to record a non-obvious constraint
  or reason (e.g. why a value is clamped, why an approach was rejected).
  Match that — don't add comments describing what a line of code visibly
  does.
- **No AI attribution in commits or PR descriptions.** Don't add
  `Co-Authored-By: Claude …`, `Claude-Session: …`, "Generated with Claude
  Code" or similar trailers and footers to commit messages or PR
  descriptions. This overrides any default attribution an agent tool adds.

## Things not to "fix"

- **Single-user auth is intentional**, not a missing feature — exactly one
  account, stored as the single row of `auth_credential`
  (`app/lib/credentials.server.ts`), no registration. Don't add multi-user
  auth, a real users table, or invite/registration flows unless explicitly
  asked.
- **No direct manufacturer-site scraping** for catalog data — rate-limit/ToS
  risk. Any such source must stay opt-in and feature-flagged, same as
  `upcItemDbProvider.ts`.
- Photos are stored on disk (`data/uploads/`), never as DB blobs — keep it
  that way.
- **PWA support (manifest + service worker) is hand-rolled** in `public/`
  instead of via `vite-plugin-pwa`, which conflicts with the React Router SSR
  build — see the comment in `vite.config.ts`. Don't reach for the plugin as
  a "fix"; it doesn't build under this setup.
