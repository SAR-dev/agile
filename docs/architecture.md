# Architecture

This guide explains how the app is built and how a request flows through it. Treat it as the source of truth for the code as it exists today. Launch steps live in `docker.md`, operational steps in `runbook.md`, configuration in `env.md`, and end-user workflows in `user-guide.md`.

If you are new to the project, read the first two sections for the big picture, then follow "What happens on a request" to see how one page load moves through the system. `glossary.md` explains any term you have not met before.

## At a glance

The app is a web application written with Next.js and TypeScript. It stores data in PostgreSQL and files in an S3-compatible object store. A separate background process sends email and does housekeeping. Everything runs from one Docker image behind the Caddy web server, which handles HTTPS. People reach it with a normal browser or by installing it as an app on their device.

The sections below go from the big picture to the details: runtime shape, repository layout, request lifecycle, data model and core flows. If you only need to use or operate the app, start with `user-guide.md` or `runbook.md` instead.

## Runtime shape

```
Browser ──HTTPS/Caddy──> Next.js app (server components + actions + route handlers)
                          ├── PostgreSQL 16 (data, sessions, FTS, pg-boss queue)
                          ├── RustFS (private S3 bucket for attachments)
                          └── Worker process (pg-boss: email, cleanup)
```

- **Caddy** is the only service with public interface ports. It terminates TLS, proxies the app to `app:4000`, and forwards the `files.` host to RustFS unchanged (presigned S3 signatures cover the exact path). Compose is in `../docker/docker-compose.yml`.
- Compose also publishes the app on `127.0.0.1:4000` for local access and health checks; dev Mailpit ports are loopback-only. Compose's dev override publishes Postgres and RustFS to localhost.
- **Next.js App Router** server components read data directly. Mutations go through typed server actions (`app/actions/*`) or route handlers (`app/api/*`).
- **Worker** runs pg-boss jobs from the same image (email, expired-upload cleanup). Mailpit is development only; production can use SMTP via `SMTP_*`, but the current Vercel deployment has none configured.

## Repository map

| Path                                                                                                | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/login/`, `app/login/code/`, `app/login/2fa/`, `app/invite/[token]/`, `app/auth/magic/[token]/` | Invitation-only auth flows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `app/w/[ws]/…`                                                                                      | Workspace pages: home, dashboard, projects, board, backlog, issues, epics, roadmap, sprints, wiki, settings, search, notifications                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `app/account/…`, `app/admin/…`                                                                      | Account settings and the seven system-admin pages                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `app/api/…`, `app/actions/…`                                                                        | Route handlers and server actions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `i18n/`, `messages/`                                                                                | Locale resolution (`next-intl`, no URL prefix) and the English/Japanese message catalogs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `app/page.tsx`, `app/showcase/`                                                                     | Public marketing page and component catalogue                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `app/manifest.ts`, `public/sw.js`, `public/offline.html`, `public/icons/`                           | Installable-app (PWA) manifest, service worker, offline page and icons; see "Installable app (PWA)"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `components/`                                                                                       | Feature components (`issues/`, `wiki/`, `board/`, `projects/`, `shell/`, `settings/`, `auth/`, `notifications/`, `home/`, `ai/`, `automations/`, `system/`, `uploads/`, `marketing/`)                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `components/ui/`                                                                                    | Hand-maintained shadcn-style primitives tuned for Warm Paper density                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `lib/`                                                                                              | Domain logic directories: `admin`, `ai`, `api`, `attachments`, `auth`, `automations`, `client`, `comments`, `crypto`, `db`, `devlinks`, `editor`, `export`, `feeds`, `format`, `import`, `integrations`, `images`, `issues`, `jobs`, `mock`, `notifications`, `permissions`, `preferences`, `projects`, `reports`, `search`, `sprints`, `storage`, `webhooks`, `wiki`, `workspaces`; single-file helpers include `action-result.ts`, `email.ts`, `env.ts`, `errors.ts`, `logger.ts`, `rank.ts`, `shortcuts.ts`, `time.ts`, `user-agent.ts`, `utils.ts`, `guards.ts`, `schedule.ts`, `capacity.ts`, `issue-diff.ts`, `search-params.ts` |
| `db/`                                                                                               | Drizzle schema (`schema/*.ts`), SQL migrations + snapshots, seed, client                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `worker.js`, `migrate.js`, `cli.js`                                                                 | Background jobs, migrations, admin/bootstrap commands                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `scripts/`                                                                                          | `dev-up.sh`, `quickstart.sh`, `screenshots.ts`, `check-i18n.ts`, `backup.sh`, `backup-rustfs.sh`, `restore.sh`, `release.sh`, `ensure-bucket.ts`, `import-fixtures/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `tests/`, `e2e/`                                                                                    | Vitest (real Postgres) and Playwright specs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `docs/`                                                                                             | This architecture doc, Docker launch guide (`docker.md`), user guide, glossary, decisions, runbook, env, i18n and UI checklist                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## What happens on a request

1. **Locale** — the root layout resolves the request locale in `i18n/request.ts` (user setting, `NEXT_LOCALE` cookie, `Accept-Language`, then `en`), loads the matching catalog and renders `<html lang>` with it. See `i18n.md`.
2. **Session** — `lib/auth/session.ts` reads `__Host-session` (HttpOnly, Secure, SameSite=Lax, 30 days), hashes it and loads the user. Sessions with `mfa_pending = true` may only call the 2FA endpoints.
3. **Context** — `getCtx()` (`lib/permissions/ctx.ts`) builds `{ userId, memberships, systemRole }` once per request.
4. **Authorization** — `can()` / `assertCan()` (`lib/permissions/can.ts`) is the single permission helper, and tenant decisions there are membership-derived for everyone. The system role is consulted only for the installation-wide admin plane (`/admin`, `lib/admin/service.ts`); it grants no workspace access. Services use `roleIn()`, `isOwnerIn()` and `isVisibleWorkspace()` where a role or visibility value is needed.
5. **Scoped queries** — services join through `projects.workspace_id` and call `assertCan()`; wiki reads additionally apply space access (`none | view | edit | admin`) with joins to `space_members`/`spaces`. Read paths filter soft-deleted rows with `isNull(deletedAt)`.
6. **Validation** — Zod schemas at the boundary (`app/actions/*`, `app/api/*`, `lib/*/schemas.ts`, `lib/env.ts`). Failures become typed `ActionResult` errors.
7. **Mutation** — multi-row changes run in a Drizzle transaction; activity events and notifications are written last. Server actions call `revalidatePath` via `refreshWorkspacePages()`.
8. **CSRF and rate limits** — state-changing route handlers check `Origin`; server actions use Next's same-origin check. Sensitive endpoints use the Postgres fixed-window limiter (`lib/auth/rate-limit.ts`, `rateLimitGuard()`).

## Signing in

- Invitation only: a user is created by accepting an invite or by `cli.js create-workspace`. There is no signup route.
- Login is a six-digit email code or magic link, stored as HMAC/SHA-256 hashes, single use, 10-minute lifetime, five attempts, with a 60-second resend cooldown and per-email/per-IP rate limits.
- Optional TOTP 2FA: encrypted secret, replay protection by time step, one-time recovery codes. Session ids rotate when 2FA is disabled; verification of TOTP/recovery codes clears `mfa_pending` but does not rotate the session.
- **System-admin 2FA is optional.** `cli.js setup-admin-2fa` can pre-enroll an admin (stores the encrypted secret and recovery codes, prints the OTP URI once), and admins can also enroll in Account → Security like other users. Sign-in is gated by `mfa_pending` only when TOTP is actually enabled, for admins and members alike.
- Ordinary users need at least one workspace membership to log in; system admins do not.

## Who can do what

| Scope       | Roles / access                                                                                                                                                                                 |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace   | `owner`, `member`; all members see all projects in the workspace                                                                                                                               |
| Project     | Opt-in restriction: projects without `project_members` rows are open to all workspace members; listed projects resolve `lead`/`member`/`viewer` per user (workspace owners are implicit leads) |
| Wiki space  | `none`, `view`, `edit`, `admin`; owner is always admin, then `space_members`, then `spaces.default_access`                                                                                     |
| System      | `users.system_role = admin`: installation administration only (`/admin` area), CLI-only promotion/demotion; no implicit workspace access, membership still required                            |
| Attachments | Access is checked against the parent issue or page before download or presign                                                                                                                  |

The permission matrix and five-case authorization test pattern are in `.claude/skills/permissions/SKILL.md`. Admin-only UI is gated by `app/admin/_guard.ts`; mutations live in `lib/admin/service.ts`.

## Data model

PostgreSQL 16 with `citext` and `pg_trgm`. Drizzle schema is in `db/schema/*.ts`; hand-written SQL adds extensions, generated columns, indexes, CHECK constraints and triggers.

- **Identity**: `users` (with `system_role`, TOTP fields), `user_settings`, `recovery_codes`, `sessions`, `login_codes`, `invites`, `rate_limits`.
- **Workspaces**: `workspaces` (with `archived_at`, `attachment_quota_bytes`), `memberships`, `stars`.
- **Projects/issues**: `projects`, `project_members`, `project_components`, `project_releases`, `project_fields`, `statuses`, `issue_types`, `issues`, `issue_field_values`, `labels`, `issue_labels`, `issue_links`, `issue_watchers`, `issue_events`, `worklogs`, `saved_filters`, `sprint_*` tables.
- **Wiki**: `spaces`, `space_members`, `pages`, `page_versions`, `page_drafts`, `page_comments`, `page_issue_refs`, `page_templates`, `page_permissions`, `page_reactions`, `page_daily_views`.
- **Collaboration**: `comments`, `comment_reactions`, `mentions`, `notifications`, `notification_prefs`.
- **Integrations/import**: `api_tokens`, `automation_rules`, `webhook_subscriptions`, `webhook_deliveries`, `import_runs`, `import_refs`.
- **Attachments**: `attachments` (issue, comment or page parent; `pending → ready`; size/type validation and quota; `upload_context` + `original_size_bytes` support per-context server-side image processing in `lib/images/` — policies live in the `image_processing` instance setting, default off; the same per-context policy carries upload limits (`maxFileSizeBytes`, `maxFiles` per issue/comment/page target) resolved in `lib/images/context.ts` over context defaults and enforced in `lib/attachments/` plus the project-icon service).
- **Admin**: `admin_audit`, `announcements`, `instance_settings` (key/value, system-admin plane).
- **AI**: `workspace_ai_settings` (one OpenAI-compatible server per workspace; the API key is AES-256-GCM ciphertext bound to the workspace id and is never returned).
- **Search**: generated `search_vector` `tsvector` columns with GIN/trigram indexes on issues and pages (full-text, not embeddings).

`rank text COLLATE 'C'` uses fractional indexing (`lib/rank.ts`). Comments, pages and attachments are soft-deleted (`deleted_at`); reads filter with `isNull(deletedAt)`. Shared `set_updated_at()` triggers maintain mutable rows.

## Core flows

### Issues

Issue operations are split across `lib/issues/` (`create.ts`, `update.ts`, `read-model.ts`, `links.ts`, `worklogs.ts`, `saved-filters.ts`); `lib/issues/view-data.ts` builds one `IssueView` payload for both the full page and the side sheet. Descriptions are validated TipTap JSON (checks in `lib/editor/validate-content.ts`, shared with wiki content; `lib/issues/description.ts` keeps the description helpers); saves send `expectedUpdatedAt` so stale edits conflict instead of overwriting. Drafts live in `localStorage` with their base version. The board, issues list and backlog open the side sheet from local state (`components/issues/use-selected-issue.ts`): the `?selected=KEY` param is format-validated on the server and mirrored via `history.pushState`/`popstate` (Next integrates the native history API with `useSearchParams`), so opening/closing never re-renders the server page; the sheet's `getIssueViewAction` fetch remains the authorization point (`can()` + workspace scope) and distinguishes `not_found`/`forbidden` from retryable failures by error code. Issue comments are keyset-paginated by root thread (20/page, newest-first; replies preview the latest 2 with older replies fetched one page at a time — `lib/comments/read-model.ts`). Cursors are opaque `(created_at, id)` tuples with Postgres' microsecond precision and are shape-checked before they reach SQL; `comments_root_page_idx` and `comments_parent_page_idx` back the root and reply pages, and a single LATERAL query supplies each root's reply count plus its latest replies without scanning whole threads (tombstones stay visible, so no index excludes deleted rows). `?comment=` permalinks resolve the target's root thread and include the target reply itself with a focus hint for scroll/highlight. Comment writes return the touched node and patch local thread state; they never revalidate workspace pages. Comment reaction emojis are per-project data (`projects.reaction_emojis`, system-admin configured in project settings; wiki page reactions use the shared defaults) and are enforced server-side in the reaction toggles, with removal of an existing reaction always allowed.

### Attachments

Two-phase upload: `requestUploadAction` validates name/size/type/quota and returns a presigned PUT; the browser uploads directly to RustFS with XHR; `confirmUploadAction` rechecks size, sniffs the MIME type and marks the row `ready`. Downloads are permission-gated and use short-lived signed URLs.

### Sprints and backlog

`lib/sprints/lifecycle.ts` implements create/update/delete, start, complete and rollover (`queries.ts`, `history.ts` and `burndown.ts` own reads, history and the burndown series). Completion moves unfinished issues and closes `sprint_issue_history` rows. Board and backlog moves persist fractional ranks through `updateIssueAction`.

### Wiki

Wiki logic lives in `lib/wiki/` (`pages.ts`, `spaces.ts`, `read-model.ts`, `page-acl.ts`, `page-comments.ts`, `reactions.ts`, `templates.ts`, `versions.ts`, `drafts.ts`) and handles spaces, nested page trees, publish versions, restore and archive. The editor autosaves drafts and publishes explicitly; stale base versions produce a conflict warning. Inline comments store anchors; `KEY-N` references create issue chips and backlinks. Page content passes the shared TipTap validation (`lib/editor/validate-content.ts`) in the save/publish/template schemas, and renders through the same extension list and `.wiki-prose` styles as the editor (`components/wiki/editor/extensions.ts`, `app/globals.css`), so edit and published views match — including `panel` nodes (info/note/success/warning/error) imported from Confluence ADF/storage panels.

### Search and navigation

`lib/search/service.ts` runs Postgres FTS over issues and pages with access filtering, plus an `ILIKE` substring fallback on title and body (trigram-indexed) so Japanese, which the `simple` configuration cannot segment into words, still matches. Typing a full issue key jumps straight to it. The `⌘K` palette groups results and offers jump actions. Shortcuts: `C`, `/`, `G` chords (`B`/`I`/`W`/`H`/`D`/`E`/`S`/`R`/`N`), `E`, `?`, `Esc`.

### AI assist

`lib/ai/` owns the workspace AI server: `settings-service.ts` stores one OpenAI-compatible configuration per workspace (owner-managed under Settings → AI, key encrypted), `url-policy.ts` validates the URL against SSRF (pinned DNS address, no redirects, metadata blocked, private networks only with `AI_ALLOW_PRIVATE_NETWORK=1`), and `client.ts` makes the non-streaming chat-completions call. `service.ts` drafts issue descriptions and summarises wiki pages; the output is always previewed and inserted by the user, never saved automatically. Prompts and completions are never stored or logged.

### Notifications and jobs

Mentions, assignments and comments create notifications, fan out to the signed-in user's SSE stream (`/api/notifications/stream`, Postgres LISTEN/NOTIFY via `lib/notifications/realtime.ts`; payloads are ids only and clients refetch through authorized actions), and may queue email via pg-boss. Inbox items can be snoozed (`snoozed_until`) or archived (`archived_at`) and sort mentions/assignments first. The worker sends mail through `lib/email.ts`, cleans expired uploads and runs the digest job hourly (pg-boss cron in UTC); `lib/notifications/digest.ts` then sends to each opted-in user whose local time is 08:00 in their stored timezone (`user_settings.timezone`, falling back to UTC for invalid names) through the authenticated `/api/jobs/digest` route (the standalone image cannot import TypeScript modules). Email failures are logged without secrets and never fail requests. Delivery preferences (in-app/email per type) and the daily digest live under `/account/notifications`.

## Frontend

- The shell is rendered by `app/w/[ws]/layout.tsx`, `app/account/layout.tsx` and `app/admin/layout.tsx`; pages start with `<ShellBreadcrumb>` and own their `p-5` wrapper. Each of those layouts does its session and workspace lookups inside a `Suspense` boundary whose fallback is `ShellSkeleton` (`components/shell/shell-skeleton.tsx`), so a first or hard load shows the rail, sidebar and top bar as placeholders instead of the bare parent `loading.tsx`.
- The public marketing page (`app/page.tsx`) is deliberately outside the dense app UI; its CTAs are Sign in, Showcase and a "Run it locally" section (a copyable pull-and-extract command ending in `scripts/quickstart.sh` from the extracted bundle, plus a link to the public docs page `/docs/docker`, `components/marketing/docker-docs.tsx`; the page is not guarded by `proxy.ts`).
- `components/system/announcement-banner.tsx` fetches `/api/announcements/active` on mount and renders the newest active announcement for signed-in users as a non-dismissable `role="status"` strip. Kinds are `info`, `warning` and `maintenance`; `startsAt`/`endsAt` control scheduling.
- Client state (editor drafts, staged files, upload queues) stays local; saved filters are server-side per user and project (`saved_filters`). Server state is refreshed with `router.refresh()`.
- Visual rules, tokens and density live in `.claude/skills/design-system/SKILL.md`.

## Installable app (PWA)

**In plain words.** You can install the web app on a computer or phone so it opens in its own window with its own icon. This is called a progressive web app (PWA). Nothing about how the app works changes: it is the same website, the same sign-in and the same data. Because every page contains private, per-workspace information, the app is deliberately **online only**. When the network is down it shows a friendly "You're offline" page instead of old data.

**Why it is built this way.** Saving pages for offline use is what makes many PWAs fast, but here it would mean private workspace content kept on a device, possibly after the person signs out or loses access. Instead the service worker only remembers files that contain no personal data: the app's own code and styles (their file names change with every build, so they can never be out of date) and the offline page. Everything else always goes to the server.

| Piece          | File                                            | What it does                                                                                                                                                                                                                 |
| -------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifest       | `app/manifest.ts`                               | Describes the app to the browser: name, colours, icons, start page. Served at `/manifest.webmanifest` and linked automatically.                                                                                              |
| Icons          | `public/icons/*.png`, `app/apple-icon.png`      | Standard, maskable (for Android's adaptive shapes) and Apple home-screen icons, drawn from the logo.                                                                                                                         |
| Service worker | `public/sw.js`                                  | Small script the browser runs in the background. Caches `/_next/static/*` and the offline page, and shows the offline page when a page load fails. It never touches `POST` requests, server actions, API calls or page HTML. |
| Offline page   | `public/offline.html`                           | Static page with a **Try again** button (it simply reloads). Contains no workspace data.                                                                                                                                     |
| Registration   | `components/system/service-worker-register.tsx` | Starts the service worker in production only, so development stays simple. Failure is silent and harmless.                                                                                                                   |
| Page metadata  | `app/layout.tsx`                                | Theme colour, viewport and iOS "web app" settings.                                                                                                                                                                           |
| Headers        | `next.config.ts`                                | Serves `/sw.js` with `Cache-Control: no-cache` so browsers always check for a new version.                                                                                                                                   |

**Versioning.** In the source, `public/sw.js` contains the placeholder `__APP_VERSION__`. When the image is built, `docker/Dockerfile` replaces it with the `APP_VERSION` build argument, which `scripts/release.sh` sets from `--version` (the release tag). Each release therefore has a unique cache name; the browser sees a changed worker, installs it, and the new worker deletes the old caches. Builds that do not go through `release.sh` are stamped `dev`. Nobody needs to edit a version number by hand.

**Security notes.** The content security policy in `proxy.ts` already covers the worker (`script-src 'self'`), the manifest and the icons. The worker is limited to same-origin `GET` requests. Installing the app does not create any new account, token or stored credential.

## Configuration and secrets

App runtime config is parsed once in `lib/env.ts`; CLI, worker and scripts read their own variables. See `env.md` for the full list and deployment state. Never commit `.env*`, `secrets/` or real credentials.

## Testing

- `pnpm test` — Vitest against a dedicated `app_test` database; the DB is never mocked.
- `pnpm e2e` — Playwright specs: auth, issue create/upload, sprint cycle, issue UI interactions, roles, browser scenarios, marketing and admin controls. Needs a running seeded dev stack.
- `pnpm screenshots` — visits documented member/account/auth/sprint/wiki routes; admin pages are not screenshotted.
- CI runs lint, typecheck, unit tests, build, Docker build and the full Playwright suite on push/PR. Publishing a release additionally requires the `CI passed` check (including e2e) to be green on the tagged commit on `main` — see "Release" in `runbook.md`.

## Deployment and operations

See `runbook.md` for setup, releases, rollback, nightly Postgres/RustFS backups, monthly restore tests and admin bootstrap. The image is built from `docker/Dockerfile` and published to `ghcr.io/<owner>/<repo>` by `scripts/release.sh` on a GitHub release; it also carries the deployment bundle at `/deploy` (build-free base Compose file, `Caddyfile`, `.env.example`, operator scripts), so installs never need a source checkout and the repository can be private while the image stays public. Migrations are applied as a one-off command, never on app start.

## Admin operations

There are seven pages under `/admin`: Overview, Users, Workspaces, Activity, Health, Announcements and Audit. CLI-only operations are promote/demote admin and admin 2FA setup; workspace creation is available both via `cli.js` (bootstrap) and the admin UI, and backups/releases are scripts. `lib/admin/service.ts` owns mutations, `lib/admin/audit.ts` writes to `admin_audit`, and archived workspaces are hidden from members but visible to admins.

## Where to make a change

| Change              | Start here                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------- |
| New route or page   | `app/w/[ws]/…`, then `components/shell/shell-nav.ts` for nav state                                |
| Issue behavior      | `lib/issues/schemas.ts`, `lib/issues/create.ts`/`update.ts`/`read-model.ts`, `components/issues/` |
| Permission rule     | `lib/permissions/can.ts` + `permissions` skill + authorization tests                              |
| Database change     | `db/schema/*.ts` → `pnpm drizzle-kit generate` → review SQL and snapshots                         |
| Auth/session change | `lib/auth/`, `app/api/auth/`, `auth-and-sessions` skill (manual security review)                  |
| Admin change        | `app/admin/`, `app/actions/admin.ts`, `lib/admin/`, `app/admin/_guard.ts`                         |
| UI/style change     | `design-system` skill, `components/ui/`, `/showcase` first                                        |
| New visible string  | `messages/en.json` + `messages/ja.json`, then `t()`; see `i18n.md`                                |
| AI feature          | `lib/ai/`, `app/actions/ai.ts`, `components/ai/`, `components/settings/`                          |
| Deployment/backup   | `docker/`, `scripts/`, `runbook.md`, `deploy-selfhost` skill                                      |

## Non-goals

No public signup, dark theme, real-time co-editing, an AI chat assistant or live Jira/Confluence integrations. (Workspace AI is opt-in and limited to user-triggered drafts. A one-off Jira/Confluence importer is a migration, not an integration; it lives in `lib/import`.)
