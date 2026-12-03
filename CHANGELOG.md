# Changelog

Notable changes per release. Docker images are published for every tag as
`ghcr.io/lucifix/model-workshop-manager:<version>` (and on Docker Hub); pin one with
`APP_IMAGE_TAG` in `.env`.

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

[1.1.0]: https://github.com/Lucifix/model-workshop-manager/releases/tag/v1.1.0
[1.0.0]: https://github.com/Lucifix/model-workshop-manager/releases/tag/v1.0.0
