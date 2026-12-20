<div align="center">

<img src="https://raw.githubusercontent.com/Lucifix/model-workshop-manager/main/public/icon-192.png" width="96" alt="Model Workshop Manager logo">

# Model Workshop Manager

**Your model kit stash, paint shelf, and builds — self-hosted, on your own hardware.**

[Website](https://lucifix.github.io/model-workshop-manager/) ·
[Quick start](#quick-start-docker) ·
[Changelog](CHANGELOG.md) ·
[Discussions](https://github.com/Lucifix/model-workshop-manager/discussions) ·
[Report a bug](https://github.com/Lucifix/model-workshop-manager/issues/new/choose)

<a href="https://github.com/Lucifix/model-workshop-manager/releases/latest"><img src="https://img.shields.io/github/v/release/Lucifix/model-workshop-manager?style=flat-square&color=f97316&label=release" alt="Latest release"></a>
<a href="https://hub.docker.com/r/lucifix/model-workshop-manager"><img src="https://img.shields.io/docker/pulls/lucifix/model-workshop-manager?style=flat-square&logo=docker&logoColor=white" alt="Docker pulls"></a>
<img src="https://img.shields.io/badge/arch-amd64%20%7C%20arm64-0b1220?style=flat-square" alt="amd64 and arm64 images">
<a href="https://github.com/Lucifix/model-workshop-manager/actions/workflows/docker-publish.yml"><img src="https://img.shields.io/github/actions/workflow/status/Lucifix/model-workshop-manager/docker-publish.yml?branch=main&style=flat-square&label=build" alt="Build status"></a>
<a href="LICENSE"><img src="https://img.shields.io/github/license/Lucifix/model-workshop-manager?style=flat-square&color=3B6D11" alt="MIT license"></a>

<br>

<img src="https://raw.githubusercontent.com/Lucifix/model-workshop-manager/main/docs/screenshots/readme-hero.png" alt="Model Workshop Manager on mobile: the dashboard, a completed HMS Victory build, and the model catalog">

</div>

<br>

No more guessing whether you already own that Revell kit, digging through drawers for the right
shade of Tamiya paint, or losing track of build progress. Model Workshop Manager keeps your
catalog, inventory, and builds in one place — installable as an app on your phone or desktop, and
running entirely on your own server.

## Features

- 📦 **Stash vs. catalog** — a searchable catalog of models and paints, kept separate from what
  you actually own (and what's on your wishlist).
- 🎨 **10,000+ paints in one click** — the community
  [miniature-paints](https://github.com/Arcturus5404/miniature-paints) dataset, with names, codes,
  and colors for 30+ brands: Tamiya, Vallejo, Citadel, Mr. Hobby, AK, Mig, Mission Models, Humbrol,
  Revell, and more. Find it under **Import & Export → Import starter catalog**.
- 📷 **Barcode scanning** — snap the barcode on a kit box and find out straight away if you already
  own it. Optional UPCitemdb lookup (off by default, enable in Settings) pre-fills name, brand, and
  box art.
- 🛠️ **Builds** — start one in a guided flow, log progress with timestamps and photos, and see
  "required vs. owned" paints for each project.
- 🛒 **Shopping list & wishlist** — one tap turns a build's missing paints into a shopping list;
  longer-term wants live in the wishlist.
- 🖌️ **Supplies** — brushes, cement, masking tape, and other consumables, with low-stock alerts.
- 📊 **Dashboard** — stash stats, low-stock and missing-paint alerts, and recent activity at a glance.
- 🔁 **Import, export & backups** — bring in an existing collection (or that spreadsheet you've been
  keeping) via CSV/JSON, and back up or restore from the UI.
- 📱 **Installable app** — add it to your phone's home screen or your desktop as a PWA.
- 🔒 **Private by default** — single-user login, one SQLite file, photos on your own disk. No
  accounts, no cloud, no tracking.

## Quick start (Docker)

Two ways to run it: pull the published image (no clone needed — this is the one to use for a
Portainer stack), or build from source.

### Option A: pull the published image

Multi-arch (`linux/amd64` + `linux/arm64` — Raspberry Pi and ARM NAS boxes included):

- GHCR: `ghcr.io/lucifix/model-workshop-manager`
- Docker Hub: `docker.io/lucifix/model-workshop-manager`

Paste this straight into Portainer (Stacks &rarr; Add stack &rarr; Web editor) or save it as
`docker-compose.yml` anywhere — nothing needs to be filled in:

```yaml
services:
  app:
    image: ghcr.io/lucifix/model-workshop-manager:latest
    container_name: model-workshop-manager
    restart: unless-stopped
    ports:
      - 8080:3000
    environment:
      # Set true once you're serving this over HTTPS, or login will silently fail.
      SESSION_COOKIE_SECURE: "false"
      # Number of reverse proxies in front of the app, if any. Omit if none.
      # TRUST_PROXY: 1
    volumes:
      - workshop-data:/data
      - workshop-backups:/backups

volumes:
  workshop-data:
  workshop-backups:
```

Everything else (database path, uploads, port inside the container) is baked into the image.
For the full file — including the optional nightly-backup sidecar and bind-mount options — use
[`docker-compose.yml`](docker-compose.yml) from this repo:

```bash
mkdir model-workshop-manager && cd model-workshop-manager
curl -O https://raw.githubusercontent.com/Lucifix/model-workshop-manager/main/docker-compose.yml
curl -O https://raw.githubusercontent.com/Lucifix/model-workshop-manager/main/.env.example
cp .env.example .env          # optional tweaks — nothing required
docker compose pull
docker compose up -d
```

**Updating:** `docker compose pull && docker compose up -d` — see [CHANGELOG.md](CHANGELOG.md)
for what's new.

### Option B: build from source

```bash
git clone https://github.com/Lucifix/model-workshop-manager.git && cd model-workshop-manager
cp .env.example .env          # optional tweaks — nothing required
docker compose up -d --build  # migrations run automatically on boot
```

**Updating:** `git pull && docker compose up -d --build`

Both options open `http://localhost:8080` (or whatever `HOST_PORT` you set) — first visit shows a
one-time setup screen to create your username/password, then you're logged in. To start with a
full paint catalog instead of an empty one, open **Import & Export → Import starter catalog**.

**Stopping:** `docker compose down` (your data lives in the `workshop-data` volume, untouched)

> **Before you expose this anywhere:** it's a single-user app meant for your LAN or a VPN
> (Tailscale/WireGuard), not the open internet. See [Security](#security) below.

### Environment variables

Nothing is required — every variable has a working default.

<details>
<summary>All variables</summary>

All set in `.env` (copied from `.env.example`), read by `docker-compose.yml`.

| Variable                | Required | Default          | What it does                                                                                                                                               |
| ----------------------- | -------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SESSION_SECRET`        | No       | _(generated)_    | Signs the session cookie. Unset, a random key is generated on first boot into the data volume (`/data/session-secret`). Set it only to pin your own key.   |
| `SESSION_COOKIE_SECURE` | No       | `false`          | Set `true` once served over HTTPS — otherwise the browser won't send the cookie and login silently fails.                                                  |
| `TRUST_PROXY`           | No       | _(off)_          | Set to the number of reverse proxies in front of the app (usually `1`) so the login rate limiter sees real client IPs. `true` is refused — it's spoofable. |
| `HOST_PORT`             | No       | `8080`           | Host port the app is served on.                                                                                                                            |
| `APP_PORT`              | No       | `3000`           | Port the app listens on inside the container. Rarely needs changing.                                                                                       |
| `APP_IMAGE_TAG`         | No       | `latest`         | Which published image tag to run (`latest`, or a pinned version like `1.2.3`). Ignored when building from source.                                          |
| `APP_UID` / `APP_GID`   | No       | `1000`           | uid:gid the container runs as. Set these to match the owner of `WORKSHOP_DATA_DIR`/`BACKUP_DIR` if bind-mounting.                                          |
| `WORKSHOP_DATA_DIR`     | No       | _(named volume)_ | Host path for the database + uploaded photos, instead of the `workshop-data` Docker volume — e.g. a NAS mount.                                             |
| `BACKUP_DIR`            | No       | `./backups`      | Host path where backups (in-app, manual script, and the nightly job) are written.                                                                          |
| `BACKUP_RETENTION_DAYS` | No       | `14`             | How many days of nightly backups to keep before pruning.                                                                                                   |

</details>

## Local development

A single React Router v8 (framework mode) app &rarr; Express &rarr; Drizzle ORM &rarr; SQLite, one
Node process behind Docker Compose. React + TypeScript UI and API resource routes live in the same
app; photos live on disk, never as DB blobs.

Requires Node.js 22+ (see `.nvmrc` — `better-sqlite3` needs a matching native build; older Node
versions fail silently instead of erroring).

```bash
npm install
npm run db:migrate && npm run db:seed   # first time only
npm run dev                              # :3000 — one process, UI + API
```

Open `http://localhost:3000`. Run tests with `npm test`.

## Security

This is a **single-user private app** and it requires login — but login raises the bar, it isn't
a substitute for not exposing an unaudited personal app to the open internet. Keep it behind a
reverse proxy, LAN-only or on a VPN.

<details>
<summary>Implementation details</summary>

- The whole API is protected by default (allow-list of exactly four public paths:
  `/api/health`, `/api/auth/login`, `/api/auth/me`, `/api/auth/setup`) — new routes are guarded
  automatically, and need the browser login unless deliberately opened to API tokens (see below).
- Credentials are one username/password row in the database (no user table — deliberately
  single-user), hashed with scrypt. First visit to a fresh install shows a one-time setup screen
  to create them; `AUTH_USERNAME`/`AUTH_PASSWORD` in `.env` are an optional way to seed that same
  row on first boot instead (e.g. bringing an existing deployment forward) and are never read
  again afterwards. Change your password any time from Settings. Forgot it? There's no email
  flow — run `docker compose exec app npm run auth:reset` and you'll get the setup screen again
  (or, if `AUTH_USERNAME`/`AUTH_PASSWORD` are still set in `.env`, the next restart quietly
  recreates that same login instead — remove them from `.env` first if you want a blank setup
  screen).
- Sessions are a signed, `httpOnly` cookie (React Router's cookie session storage) — no
  server-side session store to run or lose. The 30-day expiry is stored _inside_ the signed
  payload and checked on every request, not left to the browser's cookie lifetime.
- With no session store there is nothing to delete, so logging out can only clear the browser's
  copy of the cookie. Changing your password (or running `auth:reset`) invalidates every other
  existing session immediately, the same way — no reason to also rotate the signing key for that.
  Deleting `/data/session-secret` (or changing `SESSION_SECRET`, if you set one) and restarting
  remains the blunter, whole-app option.
- The login endpoint is rate-limited (5 attempts/minute). Behind a reverse
  proxy, set `TRUST_PROXY` (see the table above) or that budget is shared
  across all clients rather than counted per client.
- The cookie-signing key is 32 random bytes generated on first boot and stored with `0600`
  permissions at `/data/session-secret`, outside the database — so a backup restore doesn't sign
  you out. `SESSION_SECRET` overrides it if set.
- Set `SESSION_COOKIE_SECURE=true` once this is served over HTTPS, otherwise the browser won't
  send the cookie and login will silently fail.
- File uploads are size-capped (25 MB/file) but not otherwise scanned.

</details>

### API tokens

Scripts and other tools (for example an MCP server) can use the API with a token instead of your
login. Create one under **Settings → API tokens** and send it as a header:

```bash
curl -H "Authorization: Bearer mwm_…" http://localhost:3000/api/models
```

- **Read-only** tokens can only read; **read & write** tokens can also add, change and delete.
- A token reaches your catalog, inventory, builds, shopping list, wishlist, supplies, the
  dashboard, and import/export. It can **never** reach your account, other tokens, backups,
  settings, the barcode lookup, or photo and PDF uploads. Those need the browser login.
- The token is shown once, when you create it. Only a SHA-256 hash is stored, so neither the
  database nor a backup contains a usable token.
- Creating a token asks for your password. Tokens expire after the time you choose (30 days,
  90 days, 1 year, or never), and revoking one takes effect immediately.
- Changing your password does **not** revoke tokens. Revoke them in Settings. Restoring a backup
  and `npm run auth:reset` revoke **all** tokens.
- Only the `Authorization` header is accepted, never a token in the URL. On plain HTTP a token
  can be read by anyone on the same network, just like the login cookie, so the advice above
  (LAN/VPN only, HTTPS if you can) applies to tokens too.

### API reference (OpenAPI)

Every endpoint a token can reach is described in an OpenAPI 3.1 file: what to send, what comes
back, and which errors to expect. Load it into a tool like Swagger UI or Postman, or generate a
client from it.

- [`docs/openapi.json`](docs/openapi.json) in this repo, for the latest code.
- `/api/openapi.json` on your own install, for exactly the version you're running. It needs a
  token or the browser login, like the rest of the API.

The spec follows the app's version. Breaking changes to the API are listed in the
[changelog](CHANGELOG.md). Errors are JSON with an `error` code, for example `not_found`,
`validation_error`, or `invalid_token`.

## Backup & restore

Three ways to get a backup, easiest first: the **Backups tab** in the app (create, list,
download, restore, delete), an **automated nightly snapshot** (a `docker-volume-backup` sidecar
container, opt-in — see below), or `./scripts/backup.sh` for a manual one from the shell. All
three produce the same tarball format, so a backup from any one can be restored via any other.

<details>
<summary>Details</summary>

- **In-app Backups tab** (Import & Export page) — the easiest path day to day.
  Uploaded archives are capped at 2 GiB, and refused if they expand past 4 GiB
  on extraction.
- **Automated nightly backup** — opt-in: `docker compose --profile backup up -d`. The `backup`
  service in `docker-compose.yml`
  ([`offen/docker-volume-backup`](https://github.com/offen/docker-volume-backup)) snapshots the
  `workshop-data` volume to `BACKUP_DIR` every night at 03:00, pruning by `BACKUP_RETENTION_DAYS`.
  Point `BACKUP_DIR` at a real host path already covered by whatever backs up your other apps. It's
  opt-in because it needs access to the Docker socket to pause the app during the snapshot, which
  is root-equivalent on the host — the in-app Backups tab above doesn't need it.
- **Manual script** — `./scripts/backup.sh` writes a timestamped `.tar.gz` of the database and
  uploaded photos to `$BACKUP_DIR`. Restore steps are in the comments at the top of the script:
  stop the stack, extract the tarball's `database/` and `uploads/` into the `workshop-data`
  volume, restart.

</details>

## Contributing

Bug reports, feature requests, and PRs are welcome — see
[CONTRIBUTING.md](.github/CONTRIBUTING.md) for dev setup and conventions. Please also
read the [Code of Conduct](.github/CODE_OF_CONDUCT.md). Found a security issue? See
[SECURITY.md](.github/SECURITY.md) instead of opening a public issue.

## License

[MIT](LICENSE)

---

<p align="center">
  If this saves you from buying the same kit twice, a ⭐ helps other modellers find it.
</p>
