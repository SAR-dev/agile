# Architecture

How this app is built and how a request flows through it. This is the source of truth for the code as it exists today; operational steps live in `runbook.md`, configuration in `../env.md`, and end-user workflows in `user-guide.md`.

## Runtime shape

```
Browser ──HTTPS/Caddy──> Next.js app (server components + actions + route handlers)
                          ├── PostgreSQL 16 (data, sessions, FTS, pg-boss queue)
                          ├── RustFS (private S3 bucket for attachments)
                          └── Worker process (pg-boss: email delivery, cleanup)
```

- **Caddy** is the only public entry point. It terminates TLS, forwards the app to `app:4000` and the `files.` host to RustFS unchanged (presigned S3 signatures cover the exact path). Production Compose is in `../docker/docker-compose.yml`; headers and proxy rules are in `../docker/Caddyfile`.
- **Next.js App Router** server components read data directly. Mutations go through typed server actions (`app/actions/*`) or route handlers (`app/api/*`).
- **Worker** runs queued jobs from `pg-boss` (email, expired-upload cleanup). It is a separate process from the same image.
- **Mailpit** is development only; production uses SMTP (`SMTP_*`).

## Repository map

| Path                                | Purpose                                                                                                                     |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `app/`                              | Routes: `(auth)`, `w/[ws]`, `account`, `api`, `showcase`, error/loading pages                                               |
| `components/`                       | Feature components (`issues/`, `wiki/`, `board/`, `shell/`, `settings/`, `auth/`, `marketing/`)                             |
| `components/ui/`                    | Hand-maintained shadcn-style primitives tuned for Warm Paper density                                                        |
| `lib/`                              | Domain logic: `auth`, `permissions`, `issues`, `wiki`, `sprints`, `attachments`, `search`, `email`, `env`, `format`, `time` |
| `db/`                               | Drizzle schema (`schema/*.ts`), SQL migrations + snapshots, seed, client                                                    |
| `worker.js`, `migrate.js`, `cli.js` | Background jobs, migrations, admin/bootstrap commands                                                                       |
| `scripts/`                          | `dev-up.sh`, `screenshots.ts`, `backup.sh`, `backup-rustfs.sh`, `restore.sh`                                                |
| `docker/`                           | Dockerfile, Compose, Caddyfile, host-port dev override                                                                      |
| `tests/`, `e2e/`                    | Vitest (real Postgres) and Playwright specs                                                                                 |
| `docs/`                             | This architecture doc, user guide, decisions, runbook                                                                       |

## Request lifecycle

1. **Session** — `lib/auth/session.ts` reads `__Host-session` (HttpOnly, Secure, SameSite=Lax, 30 days), hashes it, and loads the user. Sessions with `mfa_pending = true` are only usable by the 2FA endpoints.
2. **Context** — `getCtx()` (`lib/permissions/ctx.ts`) builds `{ userId, memberships, systemRole }` once per request.
3. **Authorization** — `can()` / `assertCan()` (`lib/permissions/can.ts`) is the only permission helper. Resolve the workspace from the resource itself, never from a client-supplied slug; outsider access returns _not found_, not _forbidden_.
4. **Scoped queries** — helpers in `lib/db/scope.ts` join through `projects.workspace_id`; wiki reads additionally apply space access (`none | view | edit | admin`). `roleIn()`, `isOwnerIn()` and `isVisibleWorkspace()` are the only places that may widen scope for a system admin.
5. **Validation** — Zod schemas at the boundary (`app/actions/*`, `app/api/*`, `lib/*/schemas.ts`, `lib/env.ts`). Failures become typed `ActionResult` errors, never raw exceptions.
6. **Mutation** — multi-row changes run in a Drizzle transaction; activity events and notifications are written last. Server actions call `revalidatePath` via `refreshWorkspacePages()`.
7. **CSRF** — state-changing route handlers check `Origin` (`lib/auth/http.ts`); server actions use Next's built-in same-origin check. Sensitive endpoints use the Postgres fixed-window limiter (`lib/auth/rate-limit.ts`, `rateLimitGuard()`).

## Authentication and sessions

- Invitation only: a user is created by accepting an invite or by `cli.js create-workspace`. There is no signup route.
- Login is a 6-digit email code or magic link, stored as HMAC/SHA-256 hashes, single use, 10-minute lifetime, five attempts, with a 60-second resend cooldown and per-email/per-IP rate limits.
- Optional TOTP 2FA: encrypted secret, replay protection by time step, one-time recovery codes, and session-id rotation after enabling/disabling.
- A system admin can log in without any workspace membership; everyone else needs at least one. Session listing and revocation live under `/account/security`; cookie flags and the `mfa_pending` rule are covered by tests in `tests/auth/`.

## Authorization model

| Scope        | Roles / access                                                                                             |
| ------------ | ---------------------------------------------------------------------------------------------------------- |
| Workspace    | `owner`, `member`; all members see all projects in the workspace                                           |
| System admin | `users.system_role = admin`: full access to every workspace without a membership; CLI-only promotion       |
| Project      | No per-project roles; membership is the gate                                                               |
| Wiki space   | `none`, `view`, `edit`, `admin`; owner is always admin, then `space_members`, then `spaces.default_access` |
| Attachments  | Access is checked against the parent issue or page before download or presign                              |

The current permission matrix and the required five-case authorization test pattern are in the `permissions` skill (`.claude/skills/permissions/SKILL.md`).

## Data model

PostgreSQL 16 with `citext` and `pg_trgm`. Drizzle schema is in `db/schema/*.ts`; hand-written SQL handles extensions, generated columns, indexes, CHECK constraints and triggers.

Key tables and relationships:

- **Identity/workspace**: `users` (with `system_role`), `workspaces`, `memberships`, `sessions`, `login_codes`, `invites`, `rate_limits`, `admin_audit`.
- **Projects/issues**: `projects`, `issues` (type, status, priority, `rank`, sprint, parent, estimate, due date), `labels`, `issue_links`, `issue_events`, `watchers`, `comment_reactions`.
- **Sprints**: `sprints` (`planned → active → completed`), `sprint_issue_history`, with a partial unique index allowing one active sprint per project.
- **Wiki**: `spaces`, `space_members`, `pages`, `page_versions`, `page_drafts`, `page_comments` (anchored inline comments), `page_issue_refs`, `page_templates`.
- **Collaboration**: `comments`, `mentions`, `notifications`, `stars`.
- **Attachments**: `attachments` (issue, comment or page parent; `pending → ready`; size/type validation and quota).
- **Search**: generated `search_vector` `tsvector` columns with GIN/trigram indexes on issues and pages (full-text, not vector embeddings).

`rank text COLLATE 'C'` uses fractional indexing (`lib/rank.ts`), so a move inserts between neighbours without renumbering. Comments, pages and attachments are soft-deleted (`deleted_at`); read paths filter with `notDeleted()`. Shared `set_updated_at()` triggers maintain mutable rows.

## Core flows

### Issues

`lib/issues/service.ts` owns create/update/status/link/watch operations; `lib/issues/view-data.ts` builds one `IssueView` payload for both the full page and the side sheet (`getIssueViewAction`). Descriptions are stored as validated TipTap JSON (`lib/issues/description.ts`), not rendered HTML; saves send `expectedUpdatedAt` so a stale edit becomes a conflict instead of a silent overwrite. Unsaved drafts are kept in `localStorage` with the base version, and navigation warns while dirty.

### Attachments

Two-phase upload: `requestUploadAction` validates name/size/type/quota and returns a presigned PUT; the browser uploads directly to RustFS with XHR (progress/cancel); `confirmUploadAction` rechecks size, sniffs the MIME type, rejects executables, and marks the row `ready`. Downloads are permission-gated and redirect to a short-lived signed URL. Pasted/dropped screenshots in the description are uploaded and inserted by their download path; the create dialog stages files until the issue exists.

### Sprints and backlog

`lib/sprints/service.ts` implements create/update/delete, start, complete and rollover. Completion moves unfinished issues to the backlog, an existing sprint, or a new one, closes `sprint_issue_history` rows, and backfills history for older memberships. Burndown combines history with `issue_events`. Board drag and backlog moves persist fractional ranks through `updateIssueAction`.

### Wiki

`lib/wiki/service.ts` handles spaces, nested page trees, publish versions, restore and archive. The TipTap editor autosaves drafts and publishes explicitly; stale base versions produce a conflict warning. Inline comments store `{from, to, quote}` anchors. Plain `KEY-N` references are extracted to `page_issue_refs`, which drive issue chips and "Mentioned in" backlinks.

### Search and navigation

`lib/search/service.ts` runs Postgres FTS over issues and pages with an ILIKE fallback and access filtering (wiki spaces are scoped). The `⌘K` palette (`components/shell/`) groups results and exposes jump actions. Global shortcuts: `C` create, `/` search, `G B` / `G I` / `G W` navigate, `E` edit, `?` help, `Esc` close.

### Notifications and jobs

Mentions, assignments and comments create `notifications` rows and may queue an email job via `pg-boss`. The worker sends mail through `lib/email.ts` and runs the nightly cleanup of expired uploads. Email failures are logged without codes or tokens and never fail the request.

## Frontend architecture

- `components/shell/workspace-shell.tsx` renders the rail, sidebar, top bar, bell and command palette once around page content; pages start with `<ShellBreadcrumb>` and own their `p-5` wrapper.
- Visual rules, tokens, density and component inventory live in the `design-system` skill (`.claude/skills/design-system/SKILL.md`). Warm Paper is light-only; color carries status/priority/type only.
- Client state is local: editor drafts, staged files, upload queues and saved filters (`localStorage`, keyed per project). Shared data comes from server components and is refreshed with `router.refresh()` plus a sheet-specific reload where needed.

## Configuration and secrets

All environment access goes through `lib/env.ts` (Zod). Defaults point to local Compose services; production must set real secrets. See `../env.md` for every variable and the secret-rotation rules. Never commit `.env*`, `secrets/` or real credentials.

## Testing

- `pnpm vitest run` — unit and integration tests against a dedicated `app_test` database; the database is never mocked.
- `pnpm playwright test` — end-to-end flows (login, issue create/upload, sprint cycle, issue UI interactions). `DATABASE_URL` and `MAILPIT_URL` can override local service endpoints.
- `pnpm screenshots` — visits every route against seeded demo data and writes PNGs plus `report.json`.
- Every task must pass `biome ci`, `tsc --noEmit` and the relevant tests before commit.

## Deployment and operations

See `runbook.md` for first setup, releases, rollback, nightly Postgres/RustFS backups, monthly restore tests, health checks and secret rotation. The production image is built from `docker/Dockerfile` and published to `ghcr.io/<owner>/<repo>` by `scripts/release.sh` when a GitHub release is published; CI runs the full Playwright suite first. Migrations are applied as a one-off command, never on app start.

## Where to make a change

| Change                   | Start here                                                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| New route or page        | `app/w/[ws]/…`, then `components/shell/shell-nav.ts` for nav state                                                          |
| Issue fields/behavior    | `lib/issues/schemas.ts`, `lib/issues/service.ts`, `components/issues/`                                                      |
| Permission rule          | `lib/permissions/can.ts` + the `permissions` skill + authorization tests                                                    |
| Database change          | `db/schema/*.ts` → `pnpm drizzle-kit generate` → review SQL and snapshots → `docs/decisions.md` if it changes a design rule |
| Admin role               | `cli.js promote-admin` / `demote-admin` (server only), `lib/permissions/can.ts`, `lib/auth/user.ts`, `app/admin/`           |
| Auth/session change      | `lib/auth/`, `app/api/auth/`, and the `auth-and-sessions` skill (manual security review required)                           |
| UI/style change          | `design-system` skill, `components/ui/`, `/showcase` first                                                                  |
| Deployment/backup change | `docker/`, `scripts/`, `runbook.md`, `deploy-selfhost` skill                                                                |

## Admin operations

System admins have six dedicated surfaces under `/admin`:

| Page                   | Purpose                                                                 |
| ---------------------- | ----------------------------------------------------------------------- |
| `/admin`               | Overview of workspaces, users and the newest audit entries              |
| `/admin/users`         | Search users; deactivate/reactivate, revoke sessions, reset 2FA         |
| `/admin/workspaces`    | Counts, archive/restore, attachment quota overrides                     |
| `/admin/health`        | DB latency, object-storage reachability, pg-boss jobs and record counts |
| `/admin/announcements` | Create/deactivate instance-wide banner messages                         |
| CLI only               | Promote/demote admins, set up admin TOTP, create workspaces, backups    |

`lib/admin/service.ts` owns these mutations, `lib/admin/audit.ts` records them in `admin_audit`, and `app/actions/admin.ts` keeps the server actions thin. Archived workspaces are filtered out of `listForUser()` and rejected by `getBySlugScoped()` for normal members. The root layout renders the newest active announcement from `announcements`.

## Non-goals

No public signup, no dark theme, no real-time co-editing, no server-side AI assistant, no third-party Jira/Confluence integrations, and no per-project roles. These are deliberate scope decisions recorded in `decisions.md`.
