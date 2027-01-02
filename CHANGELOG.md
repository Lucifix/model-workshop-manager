# Changelog

Notable changes per release. Docker images are published for every tag as
`ghcr.io/lucifix/model-workshop-manager:<version>` (and on Docker Hub); pin one with
`APP_IMAGE_TAG` in `.env`.

## [1.4.0] — 2027-01-02

Builds and models can now be deleted from the app. No database changes.

- **Delete a build** — a button on the build page removes the build with its log, photos and paint
  list, after a confirmation. The kit stays in your catalog. API tokens with write access can do the
  same with `DELETE /api/projects/:id`. Thanks to @GuedesTom for the API side (#40, #41, #60).
- **Delete a model** — a button on the model page removes the kit from your catalog, along with its
  uploaded box photo and instructions PDF. If you still own it or have builds of it, the page tells
  you what to remove first (#60).
- **Dependencies** — `tar` updated to 8.1.6 (#58).

## [1.3.0] — 2026-12-29

A documented API, a tidier Settings page and alphabetical lists. No database changes. If you have
scripts using the API, check the "API is stricter" entry below before upgrading.

- **API reference** — every endpoint an API token can reach is now described in an OpenAPI 3.1
  spec: what to send, what comes back and which errors to expect. Read it in
  [`docs/openapi.json`](docs/openapi.json), or at `/api/openapi.json` on your own install (needs a
  token or login). See the README's "API reference" section (#53, toward #48).
- **API is stricter** — requests that used to be ignored or misread now get a clear error (#53):
  - The wrong request type gets `405` with an `Allow` header. Before, 21 endpoints ignored it: for
    example, `DELETE /api/models` created a model.
  - Invalid URL filters, such as `?manufacturerId=abc` or a paints `limit` over 200, get `400`
    instead of an empty or shortened list.
  - Badly formed JSON, broken uploads and ids that point at a missing entry get `400` instead of
    `500`. A build that doesn't exist gets `404`.
- **Redesigned Settings page** — clearly labelled sections, currency and barcode lookup save as soon
  as you change them, and the token form opens only when you need it (#54).
- **Alphabetical lists** — manufacturers are now sorted by name everywhere, instead of in the order
  they were added. Paints, tags, supplies and the add-model suggestions ignore upper/lower case, so
  "ak Interactive" no longer comes after "Zvezda" (#55, #56).
- **Fixed: build log entries** — the API could edit or delete a log entry through a different
  build's address. Entries are now tied to their own build (#53).
- **Fixed: deleting a kit you own or have built** — this failed with a server error. It's now
  refused with `409`, the same way paints already are (#53).

## [1.2.0] — 2026-12-20

API tokens for scripts and other tools, plus two fixes to how kits are stored. **Back up before
upgrading:** this release adds a database table (created automatically on start), and going back
to `1.1.0` afterwards isn't supported.

- **API tokens** — scripts and integrations (for example an MCP server) can now use the API with a
  token instead of your login. Create one under **Settings → API tokens**: read-only or read &
  write, expiring after 30 days, 90 days, 1 year or never, and revocable at any time. A token
  reaches your catalog, inventory, builds and lists, never your account, backups or settings. Only
  a hash is stored, and the token is shown once. Restoring a backup or running `auth:reset`
  revokes all tokens; changing your password doesn't. See the README's "API tokens" section
  (#51, toward #48). The API itself isn't documented as a stable contract yet. That comes with
  the OpenAPI spec, and until then endpoints may still change.
- **Edit owned model entries** — `PATCH /api/inventory/models/:id` updates an entry in place and
  keeps its id. Any request other than `PATCH` or `DELETE` now gets `405`; before, it deleted the
  entry (#34, #50).
- **No more duplicate kits** — adding or editing a model is refused when that manufacturer already
  has a kit with the same number, ignoring upper/lower case and extra spaces. The API returns
  `409` with the existing model's id, and the app shows which kit it is. CSV/JSON import uses the
  same rule, so it now also skips `mm-123` when `MM-123` exists (#50).

## [1.1.0] — 2026-12-03

Security fixes in runtime dependencies, plus one small feature. Upgrading is recommended for anyone
pinned to `1.0.0`, `1.0` or `1`.

- **Security: `tar` 7.5.22 → 8.1.1** — fixes the node-tar path-traversal advisories (including
  CVE-2026-140249 and CVE-2026-140245: symlinks that escape the extraction directory) along with
  its parser crash and memory-exhaustion advisories. `tar` is what extracts an uploaded backup on
  restore. That path already rejected archives containing links, which limited the exposure.
- **Security: `react-router` 8.5.2** — fixes prototype pollution in the turbo-stream decoder, an
  SSR route-manifest DoS, and a meta-refresh XSS.
- **Wishlist notes** — notes on wishlist items are now shown, can be added from the form, and
  survive an Undo after removal (#38, thanks @GuedesTom).
- Routine dependency updates (`zod`, `body-parser`, `qs`, `ip-address`) and dev-only security
  updates (`vitest`, `vite`, `cross-spawn`).

## [1.0.0] — 2026-10-17

First tagged release.

- **Catalog & inventory** — models, paints, and supplies, with the catalog kept separate from what
  you own. One-click starter paint catalog: 10,000+ paints from 30+ brands via the community
  [miniature-paints](https://github.com/Arcturus5404/miniature-paints) dataset.
- **Add a kit fast** — scan a barcode from a photo, get warned if you already own it, and
  optionally pre-fill name, brand, and box art from UPCitemdb (off by default; enable in Settings).
- **Builds** — guided build setup, progress log with photos (entries editable and deletable),
  "required vs. owned" paint matching, one-tap shopping list for missing paints, and a wishlist.
- **Self-hosting** — multi-arch (`amd64` + `arm64`) image on GHCR and Docker Hub, first-run setup
  screen instead of env-var credentials, auto-generated session secret, in-app backups plus an
  optional nightly snapshot sidecar.
- **Installable PWA** on phone and desktop.

[1.4.0]: https://github.com/Lucifix/model-workshop-manager/releases/tag/v1.4.0
[1.3.0]: https://github.com/Lucifix/model-workshop-manager/releases/tag/v1.3.0
[1.2.0]: https://github.com/Lucifix/model-workshop-manager/releases/tag/v1.2.0
[1.1.0]: https://github.com/Lucifix/model-workshop-manager/releases/tag/v1.1.0
[1.0.0]: https://github.com/Lucifix/model-workshop-manager/releases/tag/v1.0.0
