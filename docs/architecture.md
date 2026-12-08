# Architecture

How this app is built and how a request flows through it. This is the source of truth for the code as it exists today. Operational steps live in `runbook.md`, configuration in `../env.md`, and end-user workflows in `user-guide.md`.

## Runtime shape

```
Browser ──HTTPS/Caddy──> Next.js app (server components + actions + route handlers)
                          ├── PostgreSQL 16 (data, sessions, FTS, pg-boss queue)
                          ├── RustFS (private S3 bucket for attachments)
                          └── Worker process (pg-boss: email, cleanup)
```

- **Caddy** is the only service with public interface ports. It terminates TLS, proxies the app to `app:4000` and the `files.` host to RustFS unchanged (presigned S3 signatures cover the exact path). Compose is in `../docker/docker-compose.yml`.
- The app also binds `127.0.0.1:4000` for local development; dev Mailpit ports are loopback-only. Compose's dev override publishes Postgres/RustFS to localhost.
- **Next.js App Router** server components read data directly. Mutations go through typed server actions (`app/actions/*`) or route handlers (`app/api/*`).
- **Worker** runs pg-boss jobs from the same image (email, expired-upload cleanup). Mailpit is development only; production can use SMTP via `SMTP_*` but the current Vercel deployment has none configured.

## Repository map

| Path                                                                                                | Purpose                                                                                                                                                                                               |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/login/`, `app/login/code/`, `app/login/2fa/`, `app/invite/[token]/`, `app/auth/magic/[token]/` | Invitation-only auth flows                                                                                                                                                                            |
| `app/w/[ws]/…`                                                                                      | Workspace pages: home, projects, board, backlog, issues, epics, sprints, wiki, settings, search, notifications                                                                                        |
| `app/account/…`, `app/admin/…`                                                                      | Account settings and the five system-admin pages                                                                                                                                                      |
| `app/api/…`, `app/actions/…`                                                                        | Route handlers and server actions                                                                                                                                                                     |
| `app/page.tsx`, `app/showcase/`                                                                     | Public marketing page and component catalogue                                                                                                                                                         |
| `components/`                                                                                       | Feature components (`issues/`, `wiki/`, `board/`, `shell/`, `settings/`, `auth/`, `notifications/`, `home/`, `system/`, `uploads/`, `marketing/`)                                                     |
| `components/ui/`                                                                                    | Hand-maintained shadcn-style primitives tuned for Warm Paper density                                                                                                                                  |
| `lib/`                                                                                              | Domain logic: `auth`, `permissions`, `admin`, `issues`, `wiki`, `sprints`, `attachments`, `search`, `email`, `env`, `mock`, `notifications`, `preferences`, `storage`, `workspaces`, `format`, `time` |
| `db/`                                                                                               | Drizzle schema (`schema/*.ts`), SQL migrations + snapshots, seed, client                                                                                                                              |
| `worker.js`, `migrate.js`, `cli.js`                                                                 | Background jobs, migrations, admin/bootstrap commands                                                                                                                                                 |
| `scripts/`                                                                                          | `dev-up.sh`, `screenshots.ts`, `backup.sh`, `backup-rustfs.sh`, `restore.sh`, `release.sh`, `ensure-bucket.ts`                                                                                        |
| `tests/`, `e2e/`                                                                                    | Vitest (real Postgres) and Playwright specs                                                                                                                                                           |
| `docs/`                                                                                             | This architecture doc, user guide, decisions, runbook                                                                                                                                                 |

## Request lifecycle

1. **Session** — `lib/auth/session.ts` reads `__Host-session` (HttpOnly, Secure, SameSite=Lax, 30 days), hashes it and loads the user. Sessions with `mfa_pending = true` may only call the 2FA endpoints.
2. **Context** — `getCtx()` (`lib/permissions/ctx.ts`) builds `{ userId, memberships, systemRole }` once per request.
3. **Authorization** — `can()` / `assertCan()` (`lib/permissions/can.ts`) is the single permission helper. System admins bypass the membership check directly in `can()`/`assertCan()` and get `admin` space access in `effectiveSpaceAccess()`. Services use `roleIn()`, `isOwnerIn()` and `isVisibleWorkspace()` where a role or visibility value is needed.
4. **Scoped queries** — services join through `projects.workspace_id` and call `assertCan()`; wiki reads additionally apply space access (`none | view | edit | admin`) with joins to `space_members`/`spaces`. Read paths filter soft-deleted rows with `isNull(deletedAt)`.
5. **Validation** — Zod schemas at the boundary (`app/actions/*`, `app/api/*`, `lib/*/schemas.ts`, `lib/env.ts`). Failures become typed `ActionResult` errors.
6. **Mutation** — multi-row changes run in a Drizzle transaction; activity events and notifications are written last. Server actions call `revalidatePath` via `refreshWorkspacePages()`.
7. **CSRF and rate limits** — state-changing route handlers check `Origin`; server actions use Next's same-origin check. Sensitive endpoints use the Postgres fixed-window limiter (`lib/auth/rate-limit.ts`, `rateLimitGuard()`).

## Authentication and sessions

- Invitation only: a user is created by accepting an invite or by `cli.js create-workspace`. There is no signup route.
- Login is a six-digit email code or magic link, stored as HMAC/SHA-256 hashes, single use, 10-minute lifetime, five attempts, with a 60-second resend cooldown and per-email/per-IP rate limits.
- Optional TOTP 2FA: encrypted secret, replay protection by time step, one-time recovery codes. Session ids rotate when 2FA is disabled; verification of TOTP/recovery codes clears `mfa_pending` but does not rotate the session.
- **System admins must complete 2FA setup before sign-in.** `assertAdminTotpReady()` is enforced in both the code and magic-link paths; `cli.js setup-admin-2fa` stores the secret and recovery codes and prints the OTP URI once.
- Ordinary users need at least one workspace membership to log in; system admins do not.

## Authorization model

| Scope       | Roles / access                                                                                             |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| Workspace   | `owner`, `member`; all members see all projects in the workspace                                           |
| Project     | No per-project roles; membership is the gate                                                               |
| Wiki space  | `none`, `view`, `edit`, `admin`; owner is always admin, then `space_members`, then `spaces.default_access` |
| System      | `users.system_role = admin`: full access to every workspace, CLI-only promotion/demotion                   |
| Attachments | Access is checked against the parent issue or page before download or presign                              |

The permission matrix and five-case authorization test pattern are in `.claude/skills/permissions/SKILL.md`. Admin-only UI is gated by `app/admin/_guard.ts`; mutations live in `lib/admin/service.ts`.

## Data model

PostgreSQL 16 with `citext` and `pg_trgm`. Drizzle schema is in `db/schema/*.ts`; hand-written SQL adds extensions, generated columns, indexes, CHECK constraints and triggers.

- **Identity**: `users` (with `system_role`, TOTP fields), `user_settings`, `recovery_codes`, `sessions`, `login_codes`, `invites`, `rate_limits`.
- **Workspaces**: `workspaces` (with `archived_at`, `attachment_quota_bytes`), `memberships`, `stars`.
- **Projects/issues**: `projects`, `issues`, `labels`, `issue_links`, `issue_events`, `issue_watchers`, `sprint_*` tables.
- **Wiki**: `spaces`, `space_members`, `pages`, `page_versions`, `page_drafts`, `page_comments`, `page_issue_refs`, `page_templates`.
- **Collaboration**: `comments`, `comment_reactions`, `mentions`, `notifications`, `notification_prefs`.
- **Attachments**: `attachments` (issue, comment or page parent; `pending → ready`; size/type validation and quota).
- **Admin**: `admin_audit`, `announcements`.
- **Search**: generated `search_vector` `tsvector` columns with GIN/trigram indexes on issues and pages (full-text, not embeddings).

`rank text COLLATE 'C'` uses fractional indexing (`lib/rank.ts`). Comments, pages and attachments are soft-deleted (`deleted_at`); reads filter with `isNull(deletedAt)`. Shared `set_updated_at()` triggers maintain mutable rows.

## Core flows

### Issues

`lib/issues/service.ts` owns create/update/status/link/watch operations; `lib/issues/view-data.ts` builds one `IssueView` payload for both the full page and the side sheet. Descriptions are validated TipTap JSON (`lib/issues/description.ts`); saves send `expectedUpdatedAt` so stale edits conflict instead of overwriting. Drafts live in `localStorage` with their base version.

### Attachments

Two-phase upload: `requestUploadAction` validates name/size/type/quota and returns a presigned PUT; the browser uploads directly to RustFS with XHR; `confirmUploadAction` rechecks size, sniffs the MIME type and marks the row `ready`. Downloads are permission-gated and use short-lived signed URLs.

### Sprints and backlog

`lib/sprints/service.ts` implements create/update/delete, start, complete, rollover and burndown. Completion moves unfinished issues and closes `sprint_issue_history` rows. Board and backlog moves persist fractional ranks through `updateIssueAction`.

### Wiki

`lib/wiki/service.ts` handles spaces, nested page trees, publish versions, restore and archive. The editor autosaves drafts and publishes explicitly; stale base versions produce a conflict warning. Inline comments store anchors; `KEY-N` references create issue chips and backlinks.

### Search and navigation

`lib/search/service.ts` runs Postgres FTS over issues and pages with access filtering. Typing a full issue key jumps straight to it. The `⌘K` palette groups results and offers jump actions. Shortcuts: `C`, `/`, `G B`/`G I`/`G W`, `E`, `?`, `Esc`.

### Notifications and jobs

Mentions, assignments and comments create notifications and may queue email via pg-boss. The worker sends mail through `lib/email.ts`, cleans expired uploads and triggers the daily digest at 08:00 UTC through the authenticated `/api/jobs/digest` route (the standalone image cannot import TypeScript modules). Email failures are logged without secrets and never fail requests. Delivery preferences (in-app/email per type) and the daily digest live under `/account/notifications`; the stored timezone is not used for scheduling yet.

## Frontend architecture

- The shell is rendered by `app/w/[ws]/layout.tsx`, `app/account/layout.tsx` and `app/admin/layout.tsx`; pages start with `<ShellBreadcrumb>` and own their `p-5` wrapper.
- The public marketing page (`app/page.tsx`) is deliberately outside the dense app UI; its only CTA is Sign in.
- `components/system/announcement-banner.tsx` fetches `/api/announcements/active` on mount and renders the newest active announcement for signed-in users as a non-dismissable `role="status"` strip. Kinds are `info`, `warning` and `maintenance`; `startsAt`/`endsAt` control scheduling.
- Client state (editor drafts, staged files, upload queues, saved filters) stays local; server state is refreshed with `router.refresh()`.
- Visual rules, tokens and density live in `.claude/skills/design-system/SKILL.md`.

## Configuration and secrets

App runtime config is parsed once in `lib/env.ts`; CLI/worker/scripts read their own variables. See `../env.md` for the full list and deployment state. Never commit `.env*`, `secrets/` or real credentials.

## Testing

- `pnpm test` — Vitest against a dedicated `app_test` database; the DB is never mocked.
- `pnpm e2e` — Playwright specs: auth, issue create/upload, sprint cycle, issue UI interactions, roles, browser scenarios, marketing and admin controls. Needs a running seeded dev stack.
- `pnpm screenshots` — visits documented member/account/auth/sprint/wiki routes; admin pages are not screenshotted.
- CI runs lint, typecheck, unit tests, build, Docker build and the full Playwright suite on push/PR. The release workflow only builds and publishes the image; it does not gate on e2e.

## Deployment and operations

See `runbook.md` for setup, releases, rollback, nightly Postgres/RustFS backups, monthly restore tests and admin bootstrap. The image is built from `docker/Dockerfile` and published to `ghcr.io/<owner>/<repo>` by `scripts/release.sh` on a GitHub release. Migrations are applied as a one-off command, never on app start.

## Admin operations

Five pages under `/admin`: Overview, Users, Workspaces, Health and Announcements. CLI-only operations are promote/demote admin, admin 2FA setup, workspace creation, backups and releases. `lib/admin/service.ts` owns mutations, `lib/admin/audit.ts` writes to `admin_audit`, and archived workspaces are hidden from members but visible to admins.

## Where to make a change

| Change              | Start here                                                                       |
| ------------------- | -------------------------------------------------------------------------------- |
| New route or page   | `app/w/[ws]/…`, then `components/shell/shell-nav.ts` for nav state               |
| Issue behavior      | `lib/issues/schemas.ts`, `lib/issues/service.ts`, `components/issues/`           |
| Permission rule     | `lib/permissions/can.ts` + `permissions` skill + authorization tests             |
| Database change     | `db/schema/*.ts` → `pnpm drizzle-kit generate` → review SQL and snapshots        |
| Auth/session change | `lib/auth/`, `app/api/auth/`, `auth-and-sessions` skill (manual security review) |
| Admin change        | `app/admin/`, `app/actions/admin.ts`, `lib/admin/`, `app/admin/_guard.ts`        |
| UI/style change     | `design-system` skill, `components/ui/`, `/showcase` first                       |
| Deployment/backup   | `docker/`, `scripts/`, `runbook.md`, `deploy-selfhost` skill                     |

## Non-goals

No public signup, dark theme, real-time co-editing, server-side AI assistant, third-party Jira/Confluence integrations, per-project roles or public registration.
