# Branding: your name, logo and colours on your own deployment

> **Status:** planned for v1.0.0 — not yet implemented. This page is the design and rollout plan; re-check it against the code after implementation and update the status line.

Your deployment should look like *your* product, not ours. Two separate customisations are planned:

1. **Instance branding (operator-set, Docker-first):** the app name, logo, primary colour and tagline for the whole deployment, set once in `.env.production`. Everyone who signs in sees them on the landing page, sign-in screens, browser tabs and the installed app.
2. **Project icons (member-set, in-app):** each project can carry an icon — a built-in preset or an uploaded image — chosen by the workspace owner or project lead in project settings.

Explicitly **not** in scope: per-workspace branding (the workspace picker and root pages are instance-level by definition), custom favicons/PWA icon files, and editing branding from an admin screen (a possible later step; see Decisions).

## Why branding is runtime configuration, not a rebuild

Self-hosters pull the prebuilt `ghcr.io/sar-dev/agile` image — there is no build step on their server. Anything baked in at build time (for example `NEXT_PUBLIC_*` variables or edits to `messages/*.json`) cannot change per deployment. Branding therefore follows the same rule as the security headers in `proxy.ts`: **read server-side at runtime from `lib/env.ts`**, the single Zod-parsed configuration module. Unset variables keep today's shipped defaults exactly, so existing deployments see no change.

## Part A — instance branding

### Variables (`.env.production`)

| Variable | Meaning | Validation | Default when unset |
|---|---|---|---|
| `APP_NAME` | Display name everywhere (navbar, auth cards, tab title, installed app) | trimmed, 1–40 chars, no control characters | Translated names (`Agile` / `Workspace`) |
| `APP_TAGLINE` | Short description for the tab title and installed-app manifest | trimmed, ≤120 chars | Current title/description strings |
| `APP_LOGO_URL` | Logo image (shown at 24 px in the navbar and auth cards) | Same-origin path, or absolute URL on the `APP_URL` origin or the files origin; anything else is ignored | `/logo.svg` |
| `APP_PRIMARY_COLOR` | Primary colour (buttons, links, focus rings, browser theme) | `#rrggbb` hex only | Warm Paper teal `#0f766e` |

The email sender name is already yours to set: `SMTP_FROM` (for example `Acme Work <no-reply@acme.example>`) — see `docs/env.md`.

### How it is applied

- **Name:** a server-only `lib/branding.ts` exposes `getBranding()` and `applyAppName(messages, name)`. The override is applied at the two places message catalogs are assembled — `i18n/request.ts` (server translations: metadata, auth cards, recovery codes) and `i18n/pick-messages.ts` (client provider payload) — by cloning the `common`/`auth`/`landing` namespaces and replacing `appName`. Cached JSON catalogs are never mutated. The name is **not translated**: one name in all locales, as a proper noun.
- **Logo:** a small client `BrandingProvider` rendered once in the root layout carries the resolved logo URL to `BrandLink`, `AuthCard`, and both landing variants (full and the Docker minimal template). For Docker, place your file in a `./branding/` folder next to `.env.production` (the Compose app service bind-mounts it to `/app/public/branding:ro`) and set e.g. `APP_LOGO_URL=/branding/logo.svg`. PNG and SVG both work at display size; keep the artwork legible at 24 px.
- **Colour:** when `APP_PRIMARY_COLOR` is set, the root layout injects a `:root{…}` override of the Warm Paper tokens — `--primary`, `--ring`, `--type-story` take the colour directly, `--primary-strong`/`--primary-subtle` derive via `color-mix()`. The strict hex validation in `lib/env.ts` is what makes injecting the value into CSS safe.
- **Manifest/metadata:** `app/manifest.ts` reads branding at runtime (`force-dynamic`) for name, short name, description and theme colour. The shipped PWA icon files and favicons stay as they are in v1.

### Operator steps (Docker)

1. In `.env.production`, set `APP_NAME=Acme Work` (and optionally `APP_TAGLINE`, `APP_PRIMARY_COLOR=#2563eb`).
2. Put your logo at `./branding/logo.svg` beside the Compose file; set `APP_LOGO_URL=/branding/logo.svg`.
3. Recreate the app service: `docker compose up -d app`. No rebuild, no restart of Postgres needed.
4. Hard-refresh once (the old logo/name may be cached by the browser/service worker).

The same variables work on the Vercel deployment (`docs/vercel.md`); only the logo-file step differs (host the image on the `APP_URL` origin or the files origin and point `APP_LOGO_URL` at it).

## Part B — project icons users can update

### Data model

One additive, nullable column: `projects.icon_key text`, mirroring the existing `workspaces.icon_key`. A single column with a prefix convention:

| Value | Meaning |
|---|---|
| `preset:<lucide-name>` | Built-in icon chosen from the preset grid |
| `icons/<workspaceId>/<projectId>/<uuid>.<ext>` | Uploaded image stored in RustFS |
| `NULL` | No icon — fallback tile |

### Rendering

A new `ProjectIcon` component (built on the existing Avatar primitives and hash-tint palette, so it matches user avatars):

- preset → Lucide glyph in a tinted rounded tile;
- uploaded image → the image itself;
- none → initials tile derived from the project key.

It appears in the projects list, project navigation/switcher, board and backlog headers, breadcrumbs, and search results. Because the fallback is what every project shows today, existing projects look unchanged until someone sets an icon. The component lands on `/showcase` first (per the design-system rules), then in the real pages.

### Upload path (reuses the attachment machinery)

Icons are small images, but they still go through the proven upload flow instead of a new one:

1. The settings UI requests an upload; the server validates permission and issues a short-lived presigned PUT (`lib/storage/s3.ts`), following `lib/attachments/upload.ts`.
2. The browser uploads directly to RustFS; the client then confirms.
3. Confirmation re-reads the object with `headObject` — real content type and size, never the client's claim — and only then sets `icon_key` in the database.
4. Replacing or removing an icon deletes the old object. A failed validation changes nothing, including the previous icon.

Rules:

- **Who:** the existing `project:update` permission (workspace owner or project lead). The server re-checks with `can()`; a user from another workspace gets not-found, exactly like other project settings.
- **Formats/sizes:** PNG, JPG or WebP, ≤256 KB, with its own fixed cap independent of the workspace attachment quota. **No SVG uploads in v1** — an SVG served from the app origin can carry script if navigated to directly; presets cover the crisp-vector need.
- **Serving:** uploaded icons are served by an authenticated, workspace-scoped route (the attachment-download pattern, restricted-project aware) with `ETag` and short `Cache-Control` — not expiring presigned URLs, which would rot in navigation snippets.

### UI

Project settings (`/w/<ws>/p/<key>/settings`) gains an **Icon** section: preset grid (about two dozen Lucide choices), upload button, and remove button (visible only with `project:update`). The create-project dialog optionally picks a preset. Labels are translated (en/ja).

### Mock API

Per `AGENTS.md`, the read-only mock mirrors real shapes: project fixtures/types gain `iconKey: null`. No new mock endpoint (the icon binary route is a mutation/serve path, like attachment downloads).

## Testing plan

- **Part A:** new `tests/branding.test.ts` using the stub-and-reimport pattern from `tests/env.test.ts` — variable validation, logo allowlist, `applyAppName` cloning (catalogues never mutated), and "unset ⇒ defaults unchanged". Existing auth-redirect, i18n client-messages and marketing suites must pass untouched with the variables unset.
- **Part B:** the authorization matrix for icon changes (owner ✓, project lead ✓, ordinary member ✗, other-workspace ⇒ not-found); upload validation (wrong type / oversize rejected, nothing written, previous icon intact); replace/remove semantics; icon route permission and 404-when-unset cases; `ProjectIcon` rendering for preset/image/fallback.
- **Local gates:** touched Vitest suites, `pnpm biome check --write .`, `pnpm tsc --noEmit`, then a browser check with branding variables set (landing, sign-in, board screenshots) and a full icon set/upload/remove cycle in project settings.

## Rollout

1. Implement Part A and Part B on `develop`; verify with the tests and browser check above.
2. Conventional commits (one per part), push `develop`; merge into `main`, push `main`.
3. Publish the image: `scripts/release.sh --version v1.0.0 --push --latest` (see `docs/runbook.md` for the release procedure).
4. Smoke test a Compose deploy from the published image with branding variables set and a `./branding/logo.svg` mounted: landing, sign-in, manifest; then set a project icon as owner, confirm it in nav/board/list, remove it and confirm the fallback returns.
5. Sync `main` back to `develop`.

## Decisions

- **Env first, admin UI later.** Runtime env fits how this app is deployed (one image, many operators) and costs no migration. A `/admin/branding` screen backed by a singleton settings table (modelled on `announcements`, logo in RustFS, changes in `admin_audit`) remains a possible later tier; environment variables would stay the default/fallback either way.
- **One `icon_key` column** with a prefix convention, mirroring `workspaces.icon_key`, rather than separate preset/storage columns.
- **Preset + upload in the same release.** The preset picker is the default experience and the fallback; upload is mostly reuse of the attachment pipeline, so it does not justify a second release.
- **Raster uploads only.** SVG is available as built-in Lucide presets, not as user uploads, until icons are served with a sandboxing content policy.
- **Favicon and PWA icon files stay default in v1.** Name/colours adapt everywhere; generating per-instance icons is a follow-up.
