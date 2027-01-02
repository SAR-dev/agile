# Architecture

> **Looking for an illustrated, feature-by-feature walkthrough?** See the [Architecture guide](architecture/README.md): 14 parts with diagrams, sequence flows, state machines and screenshots covering how every feature works.
>
> **Looking for the complete, code-verified product feature list?** See [Features](features.md), organized by the areas users actually work in.

Agile is a Next.js 16 + TypeScript application backed by PostgreSQL 16 and S3-compatible object storage. Server Components read, Server Actions write, route handlers cover auth, files, integrations and APIs, and a standalone worker processes background jobs. Operators put an HTTPS proxy in front of the stack.

```text
Browser ──HTTPS/proxy──> Next.js app (Server Components, Server Actions, route handlers)
                          ├── PostgreSQL 16 (data, sessions, full-text search, pg-boss queue)
                          ├── RustFS (private S3-compatible attachment storage)
                          └── Worker (pg-boss: email, digests, cleanup, video, webhooks)
```

The app is self-hosted in Docker Compose. Published ports bind to loopback: the app on `127.0.0.1:4000`, RustFS on `9000`, draw.io on `8081`. The operator's proxy terminates TLS and forwards the app host, `files.<DOMAIN>` (path and `Host` unchanged so S3 signatures stay valid), and `diagrams.<DOMAIN>` to those ports. `TRUST_PROXY=1` is set only when the sole ingress overwrites `X-Forwarded-For`. See [Docker](docker.md) and the [Runbook](runbook.md).

## Repository map

| Path | Contents |
| --- | --- |
| `app/w/[ws]/...` | Workspace routes: home, projects, board, backlog, tickets, sprints, roadmap, reports, meetings, wiki, chat, settings |
| `app/account/...`, `app/admin/...`, `app/notes`, `app/feedback` | Account settings, system admin, private notes, feedback board |
| `app/login`, `app/invite/[token]`, `app/auth/magic/[token]` | Sign-in and invite flows |
| `app/actions/*` | Server Actions (one `defineAction` wrapper with Zod + `requireCtx` + `authorize`) |
| `app/api/*` | Route handlers: auth, attachments, icons, notifications/SSE, integrations, jobs, `/api/v1`, `/api/mock` |
| `app/showcase`, `app/docs` | Component catalogue and public documentation viewer |
| `components/shell/*` | App shell (desktop only): `AppShell`, `Rail`, `Sidebar`, `Topbar`, `WorkspaceShell`, `nav-items.ts` |
| `components/wiki/editor/*`, `components/wiki/editor-shell.tsx` | Shared TipTap editor, capability presets, toolbar, slash/bubble menus, custom nodes |
| `components/ui/*` | Hand-maintained shadcn-style primitives, including `ResizeHandle` and `useResizableWidth` |
| `lib/*` | Domain services (auth, permissions, tickets, wiki, sprints, AI, search, notifications, storage, email, feedback, notes) |
| `db/schema/*.ts`, `db/migrations/*` | 91 Drizzle tables across 21 schema files; 58 SQL migrations including hand-written triggers and constraints |
| `worker.js`, `migrate.js`, `cli.js` | pg-boss worker, migration runner, operator bootstrap CLI |
| `proxy.ts` | Next middleware: security headers, auth guard |
| `messages/en.json`, `messages/ja.json` | `next-intl` catalogs |
| `tests/`, `e2e/`, `scripts/screenshots.ts` | Vitest (real Postgres), Playwright, screenshot capture |

Three Compose stacks share one machine via `scripts/stack.sh <dev|local|prod>`: `dev` (services on host ports, app with `pnpm dev`), `local` (source build) and `prod` (published image). Each has its own env file, secret file, ports and volumes.

## Request lifecycle

1. **Middleware** (`proxy.ts`): sets CSP and other security headers, sends signed-out visitors on guarded paths to `/login?next=…`.
2. **Locale** (`i18n/request.ts`): resolved from the user's setting, `NEXT_LOCALE` cookie, `Accept-Language`, then English. URLs have no locale prefix.
3. **Session** (`lib/auth/session.ts`): reads `__Host-session` (`HttpOnly; Secure; SameSite=Lax`), hashes it, loads the user and checks deactivation and `mfaPending`.
4. **Context** (`lib/permissions/ctx.ts`, `getCtx()`): builds a `Ctx` with `userId`, workspace memberships, project roles, restricted project set and system role. API bearer tokens produce a confined context limited to one workspace and `read`/`write` scopes.
5. **Authorization** (`lib/permissions/can.ts`): `assertCan()` is the single gate. Every tenant query is scoped through the context and joins to the workspace from the resource rather than from client input.
6. **Validation**: Zod schemas at action, route and service boundaries; TipTap JSON gets structural validation (`lib/editor/validate-content.ts`).
7. **Mutations**: multi-row operations run in transactions; activity and notification side effects follow the main write; pages are revalidated as needed.
8. **Logging**: `lib/log-safe.ts` allowlists log properties so query values, prompts and secrets stay out of server logs.

### Configuration

`lib/env.ts` parses runtime config once with Zod. Production refuses to boot with development defaults for `AUTH_SECRET`, `TOTP_ENC_KEY`, `AI_ENC_KEY`, `JOB_SECRET` or the published RustFS credentials. Scripts, migrations, the worker and test tooling read operational variables directly from `process.env`. See [Environment variables](env.md) for the full reference.

## Authentication and identity

- **Invitation only:** no public sign-up. Accounts are created by accepting a workspace invite or by `cli.js create-workspace` / `promote-admin`.
- **Passwordless sign-in:** `/login` sends a six-digit email code or a magic link. Codes and links are HMAC-hashed, single-use, short-lived and rate-limited in Postgres (`login_codes`, `rate_limits`). `lib/auth/crypto.ts` provides `codeHash`, `recoveryHash`, `sha256Hex`, `newToken` and AES-256-GCM secret encryption.
- **Optional 2FA:** TOTP secrets encrypted with `TOTP_ENC_KEY`, plus single-use recovery codes. Enrolling creates an `mfa_pending` session restricted to 2FA endpoints. System-admin 2FA is optional and can be pre-enrolled with `cli.js setup-admin-2fa`.
- **Sessions:** stored hashed in `sessions` with device metadata and revocation; `/account/security` lists and revokes them.
- **Optional OIDC SSO:** when `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` are set, `lib/auth/oidc.ts` runs the authorization-code flow with JWKS-verified ID tokens and bounded `fetch` calls. First SSO sign-in creates a membership-less user; workspace access still requires an invite.
- **Deactivation:** users are deactivated, never deleted. Deactivation revokes sessions and API tokens immediately.

## Authorization model

Two disjoint planes:

| Plane | Scope | Access |
| --- | --- | --- |
| **System plane** | `/admin`, `lib/admin/*` | `users.system_role = 'admin'` only; CLI-granted, audit-logged (`admin_audit`) |
| **Tenant plane** | Workspaces, projects, tickets, wiki | Membership-based; system admins hold no memberships and are outsiders here |

`Ctx` carries `memberships` (`owner`/`member`), `projectRoles` (`lead`/`member`/`viewer`), `restrictedProjects`, `systemRole`, and optional API token scope (`apiWorkspaceId`, `apiScopes`). `can()` exposes 37 actions such as `workspace:view`, `workspace:manage`, `project:view`, `ticket:create`, `ticket:move`, `comment:edit`, `page:view`, `page:edit`, `space:access`, `sprint:start`, `attachment:upload`, `ai:use` and `member:role`.

Key rules:
- Projects are open to all workspace members unless `projects.restricted` is on; then only listed users (plus workspace owners as implicit leads) keep access.
- Wiki spaces use `none` / `view` / `edit` / `admin` from space defaults plus explicit grants, with optional page-level permissions.
- Invisible resources return **404**, not 403, so existence is never revealed. API tokens are 256-bit random values stored as SHA-256 hashes, confined inside `can()`, re-validated against current membership on every request, and rate-limited (300/min).
- Database triggers `memberships_no_system_admin` and `users_no_member_promotion` backstop the plane separation; `memberships_revoke_access` and `page_permissions_revoke_watch` clean up grants and watches when membership changes.

The full decision tree is in [permission-tree.md](permission-tree.md).

## Data model

PostgreSQL 16 with `citext` (case-insensitive emails) and `pg_trgm` (trigram indexes). There are 91 tables across 21 schema files and 58 migrations. Drizzle generates schema SQL; hand-written migrations add extensions, generated `tsvector` columns, GIN indexes, partial unique indexes, CHECK constraints and triggers.

### Conventions

- **Keys:** `uuid("id").primaryKey().defaultRandom()`; join tables use composite primary keys. Never serial or integer ids for public resources.
- **Timestamps:** `timestamp(..., { withTimezone: true })` with `defaultNow()`; mutable tables have an `updated_at` maintained by `set_updated_at()` triggers.
- **Emails:** `citext` custom type, always lowercase.
- **Rich text:** `jsonb` plus a plain-text twin (`description_text`, `body_text`, `content_text`) written in the same transaction.
- **Ordering:** `rank text COLLATE "C"` via the `rankText` custom type and `rankBetween()` in `lib/rank.ts` (fractional indexing). Moves update one row, never renumber a list.
- **Soft delete:** tickets, comments, pages, page comments, attachments and worklogs use `deleted_at`; normal reads filter with `isNull(deletedAt)`, and app code never hard-deletes these rows.
- **Foreign keys:** author and actor references are `ON DELETE RESTRICT`; workspace and project children cascade. Users are deactivated, not deleted.

### Table groups

| Domain | Schema file | Representative tables |
| --- | --- | --- |
| Identity | `identity.ts` | `users`, `user_settings`, `sessions`, `login_codes`, `recovery_codes`, `invites`, `rate_limits` |
| Workspaces | `workspaces.ts`, `announcements.ts` | `workspaces`, `memberships`, `stars`, `announcements` |
| Projects | `projects.ts` | `projects`, `project_members`, `statuses`, `ticket_types`, `workflows`, `workflow_statuses`, `workflow_transitions`, `workflow_assignments` (in `workflows.ts`), `labels`, `project_fields`, `project_components`, `project_releases`, `project_templates`, `ticket_templates`, `saved_filters`, `api_tokens`, `integration_endpoints` |
| Tickets | `tickets.ts` | `tickets`, `ticket_events`, `ticket_links`, `ticket_watchers`, `ticket_labels`, `checklists`, `worklogs`, `baselines`, `ticket_dev_links` |
| Comments and attachments | `comments.ts`, `attachments.ts` | `comments`, `comment_reactions`, `attachments` |
| Sprints | `sprints.ts` | `sprints`, `sprint_ticket_history` |
| Wiki | `wiki.ts` | `spaces`, `space_members`, `pages`, `page_versions`, `page_drafts`, `page_comments`, `page_reactions`, `page_permissions`, `page_backlinks`, `page_labels`, `page_templates` |
| Meetings | `meetings.ts` | `meetings`, `meeting_attendees`, `meeting_action_items`, `meeting_reminders`; `places` (in `places.ts`). The `meetings_set_booking` trigger writes a booked interval and the `meetings_place_no_overlap` exclusion constraint (`btree_gist`) refuses overlaps. A repeating meeting is one `meeting_recurrences` rule plus an ordinary `meetings` row per occurrence. `member_leave` (in `leave.ts`) holds each member's all-day leave |
| Notifications | `notifications.ts` | `notifications`, `notification_prefs` |
| AI | `ai.ts`, `ai-chat.ts` | `workspace_ai_settings`, `ai_chats`, `ai_chat_messages`, `ai_chat_folders`, `ai_chat_files`, `ai_chat_references` |
| Personal | `todos.ts`, `day-plan.ts`, `notes.ts` | `todos`, `work_plan_items`, `work_sessions`, `notes` |
| Feedback | `feedback.ts` | `feedback_posts`, `feedback_replies`, `feedback_votes`, `feedback_photos` |
| Admin/ops | `admin.ts`, `settings.ts`, `api.ts`, `import.ts` | `admin_audit`, `instance_settings`, `webhook_subscriptions`, `webhook_deliveries`, `automation_rules`, `integration_deliveries` |

### Rules enforced by the database

- One active sprint per project (partial unique index).
- `tickets_validate_parent`, `ticket_types_validate_children`, `tickets_validate_workspace` for hierarchy integrity; `tickets_resolved_at` sets resolution timestamps; `statuses_sync_resolved_at` syncs status transitions.
- `comments_validate_reply` and `page_comments_validate_reply` limit reply depth to one level.
- `pages_validate_parent` keeps a page in its space's tree; `sprint_ticket_history_live_ticket` protects history rows.
- `ticket_labels_validate_project`, attachment single-parent CHECK, canonical ordering CHECK for `relates` links, `notes_title_length_check`.
- `memberships_no_system_admin`, `users_no_member_promotion`, `memberships_revoke_access`, `page_permissions_revoke_watch`.
- `notes_set_updated_at` fires only on title or content changes, so drag-reordering does not change the displayed date or invalidate a pending save's `expectedUpdatedAt`.

### Query rules

- Every tenant query is scoped to the workspace via a join from the resource, not client input; no `lib/db/scope.ts` shortcut exists.
- Multi-row writes and read-then-write operations run in transactions.
- Lists are paginated (cursor on `(created_at, id)` or on `rank`), select only needed columns, and avoid N+1 with joins or Drizzle relational queries. Boards, backlog, tickets, epics and search use bounded windows (50 tickets per view; 500 active tickets supported per project).
- Full-text search uses generated `tsvector` columns (`simple` configuration) with GIN and `pg_trgm` indexes. Japanese body matching falls back to `ILIKE` with trigram indexes. Ticket keys such as `ENG-42` are resolved by direct lookup on project key and number, not full-text search.

## Domain flows

### Comment threads

Root comments on tickets and wiki pages can be closed (`resolved_at`) and reopened by a reply. The default list returns open threads plus `closedCount`; closed threads are a separate paged read fetched when the disclosure opens. One root comment per object can be pinned as a summary; pinning locks the parent row so concurrent pins cannot collide, and closing or deleting a pinned comment unpins it. Ticket close/reopen/pin/unpin events are excluded from home and project activity feeds.

### Attachments

Two-phase upload: request a presigned PUT, upload bytes directly to RustFS, then confirm (size, MIME sniffing, blocked executables, quota, ClamAV virus scan, mark ready). `attachments` enforces a single parent (ticket, comment, page, meeting). Description images reference `/api/attachments/<id>/download`, never a signed URL or external host, so saved documents stay valid. Downloads are permission-checked and redirect to short-lived signed URLs. System admins configure per-context image policies and virus scanning (fail-closed by default) in `/admin/settings/images`; video compression runs in the worker.

### Tickets and sprints

Ticket numbers are allocated inside the create transaction by incrementing `projects.next_ticket_number` and returning the previous value, so concurrent creates produce unique, gap-free keys. Parent rules distinguish `epic`, `epic_child` and `subtask`; workflow rules can enforce transitions, required fields and blockers. Archiving a parent detaches live children (except subtasks, which must be detached first) and records a `parentId` event.

Status moves are checked in `update()` (`lib/tickets/transition-guard.ts`) against the ticket’s workflow: assignment for project and type, then project, then the workspace default. Triggers create the default workflow, add each new status to it, and give new projects the per-type workflows. Owners edit workflows and assignments on screen (`lib/workspaces/workflows.ts`); a change that would strand tickets needs a status mapping and moves them in the same transaction (`workflow-mapping.ts`). Board columns come from the project's workflows (`project-statuses.ts`); the default and per-type workflows follow the Statuses page order. `status_transitions` is kept for one release as a fallback: no screen writes it any more, and edits to a per-type workflow are not copied back.

Sprints can be created, started, completed and rolled over. `sprint_ticket_history` closes a stint whenever a ticket leaves a sprint, so burndown, scope changes, commitment and rollover are computed from history plus status events rather than guesses.

### Wiki

Spaces hold nested pages with ACLs, drafts, publish, immutable version history, restore, templates, labels, backlinks and reactions. Publishing is a three-way block-level merge of base, current and incoming draft (`lib/wiki/merge.ts`): unrelated edits combine, identical changes collapse, and conflicting blocks become conflict panels for manual resolution. `page_backlinks` is rewritten inside the version commit transaction. Page links store only the target id, so renames and moves never break them and stored content never carries an unauthorized title. The sidebar page tree uses a slim payload and lazy children above 300 pages.

### Search and navigation

`lib/search/*` combines `tsvector` full-text matching, trigram `ILIKE` fallback for Japanese, and filter conditions. `⌘K` opens the command palette across tickets, pages and actions; navigation state (filters, tabs, views) lives in the URL.

### Notifications and jobs

Notifications are written to Postgres, pushed best-effort over SSE at `/api/notifications/stream`, and can trigger email or daily digest jobs. `worker.js` starts 13 pg-boss job handlers: `email.send`, `email.catchup`, `notification.digest`, `cleanup.expired`, `cleanup.attachments`, `video.process`, `webhook.deliver`, `meeting.reminders`, `sprint.cycles`, `automation.due_scan`, `automation.schedule`, `git.backfill` and `git.comment`. Self-hosted deployments use `JOB_DISPATCH=boss`; serverless deployments set `sweep` and trigger `/api/jobs/*` cron endpoints with `JOB_SECRET` or `CRON_SECRET`. Email delivery is best-effort: failures are logged without codes or tokens and never fail the request.

### AI and chat

Workspaces configure one OpenAI-compatible provider; the API key is encrypted with `AI_ENC_KEY` and write-only in the UI. AI drafts are previews the user inserts manually, never saved automatically.

Workspace chat lives at `/w/[ws]/chat` with a full-screen conversation beside its history and a slide-over panel on project pages. A chat can belong to a project, a ticket, a wiki page, or no project. `lib/ai/*` assembles context per question from the chat's subject (ticket, comments, relatives and mentioning wiki pages; or page, comments, child/linked pages and mentioned tickets) plus up to five `@` references, each checked against the reader's access and bounded by `token-limit.ts`. Questions and replies are private to their author, saved as plain text, capped at 50 unpinned chats per user in each workspace and project (plus up to 10 pinned chats), and removed 90 days after the last message or when membership ends. Chat files (text always; PDF and images only when a workspace owner enables each switch) are private, quota-counted and scanned.

### Inbound git events and automations

`app/api/integrations/[provider]` verifies signatures, normalizes payloads (`lib/integrations/normalize.ts`), saves them idempotently (`lib/integrations/process.ts`), then fires automations. Only the delivery that performs a merge triggers `pr.merged`. CI results are matched by commit SHA and stored per check. Unlinking sets `ticket_dev_links.removed_at` so later events neither restore the link nor run automations. `integration_deliveries` retains the last 20 verified deliveries per endpoint. Outbound webhooks are HMAC-signed with retries, and chat notifications target Slack, Discord or Teams-compatible destinations.

### Personal data and the feedback board

Todos, day plan, team view and private notes are per-user and never shared. Todos and day plan are workspace-scoped; notes at `/notes` are one global notebook per user with `rank` ordering and a text-and-formatting editor (`notes` capability preset, no uploads or embeds). `/feedback` is instance-wide, outside every workspace: signed-in users read, post and vote, authors delete their own content, and system admins delete posts or set status (audit-logged). Feedback photos use their own table because attachments require a workspace.

**App help.** Every chat (project, no project, ticket and page) can answer questions about the app itself. `lib/ai/app-docs.ts` splits the user guide (the viewer’s language) and `behavior-reference.md` into sections, one per heading and one per labelled bullet in the guide, and matches them to the question by keyword. A Japanese term list lets Japanese questions reach the English-only reference. Matches are sent in `<app_docs>` tags beside the question, within 4,000 of the 16,000 context characters, each with an absolute link to its guide section (built from `APP_URL`); the project or subject context gets what is left. The system prompt states the asker’s workspace and project role. `next.config.ts` traces the three files into the standalone build.

## API surfaces

| Surface | Purpose |
| --- | --- |
| Server Actions (`app/actions/*`) | Most mutations; `defineAction` parses with Zod, requires a session, applies an `authorize` callback and returns `ActionResult` |
| Auth & file route handlers | Login codes, magic links, 2FA, OIDC, logout, session management, attachment and icon uploads/downloads, avatar, calendar `.ics` feed |
| `/api/v1/*` | Workspace-scoped REST API documented by `/api/v1/openapi.json`: projects, tickets and status transitions, sprints, search, wiki read, API token admin |
| `/api/jobs/*` | Cron-triggered sweep endpoints authorized by `JOB_SECRET` / `CRON_SECRET` |
| `/api/health` | Checks database, migrations and storage; external uptime target |
| `/api/mock/[...path]` | Read-only fixture API for demos, screenshots and tests; disabled in production unless `ALLOW_MOCK_API=1`. Documented in [Mock fixture API](mock-api.md) |

## Frontend architecture

- **Shell:** `app/w/[ws]/layout.tsx`, `app/account/layout.tsx`, `app/admin/layout.tsx` and `app/notes/layout.tsx` render `WorkspaceShell` once so the rail, sidebar, top bar, bell and command palette survive navigation. `components/shell/nav-items.ts` owns every rail and sidebar entry (label key, icon, active rule); never build a string-keyed icon map or first-letter fallback.
- **Warm Paper:** tokens for light, dark and system themes live in `app/globals.css`; components use token classes only, with 32px controls, 8px radius, IBM Plex Sans/Mono and a CJK system stack. Color is reserved for status, priority and type. See `.claude/skills/design-system/SKILL.md`.
- **Editor:** every rich-text surface shares the TipTap extension list and `.wiki-prose` styles. `capabilities.ts` defines three presets (`full`, `notes`, `comment`) plus host capabilities (`upload`, `searchTickets`, `searchMembers`, `searchPages`, `fetchLinkEmbed`, `ai`); toolbars and menus read `featureEnabled` so a missing capability hides the control instead of creating a dead button.
- **Pages:** content only, starting with `ShellBreadcrumb`; streaming segments have `loading.tsx` skeletons and layouts wrap lookups in `Suspense` with `ShellSkeleton`. `app/loading.tsx` and `app/w/loading.tsx` also show while moving between areas, so they go through `AreaLoading`, which draws `ShellSkeleton` for signed-in destinations. A new shell area must be added to its path list. New UI components start on `/showcase` with static variants before any route uses them.

## Tests and CI

- **Vitest** (`pnpm test`) runs against a real dedicated `app_test` Postgres database and RustFS bucket — no database mocks. `tests/global-setup.ts` applies pending migrations; `tests/factories/*` provides `createUser`, `createWorkspace`, `createProject`, `createTicket`, `createSprint`, and `resetTestDb`. Authorization tests assert unauthenticated rejection, cross-workspace 404, member/owner behavior and invalid input. Coverage uses V8 with path-specific ratchets and JSON reporters that feed the README test-stats table.
- **Playwright** (`pnpm e2e`) runs locally against a production build, seeded `app_e2e` database, Mailpit and the worker. CI runs a dependency audit, Biome, typecheck, migration, schema and code health checks, Vitest, a Docker image smoke test, the screenshot job and a Compose boot with a backup and restore round trip; the Playwright suite is local-only.
- **Screenshots** (`pnpm screenshots`) captures every page, and every `?tab=` / `?view=` variant, listed in `scripts/screenshots.ts` at 1280×900 (see [Screenshots](user-guide.md#screenshots)); `scripts/update-user-guide-tutorial.mjs --from-screenshots` refreshes the illustrated tutorial in both languages.

## Operations

Error reporting is optional: with `SENTRY_DSN` set, `instrumentation.ts`, the `lib/logger.ts` hook and the `worker.js` logger hook send sanitized errors through `lib/jobs/error-reporting.mjs` (see [Runbook](runbook.md#error-reporting)).

Releases publish `ghcr.io/<owner>/<repo>:<tag>` with a deployment bundle at `/deploy`. Migrations are applied manually as a one-off container before restarting `app` and `worker`; never rely on app startup to migrate. Blue/green deploys are available via `scripts/deploy-blue-green.sh`, with destructive migrations forbidden during cutover. Nightly Postgres dumps and RustFS syncs are scheduled on the host and verified by monthly restore tests. See the [Runbook](runbook.md) for deployment, backup, restore and rollback steps.

## Non-goals

Public sign-up, offline editing of workspace data, real-time co-editing, native mobile apps, per-workspace branding, a built-in AI provider, plugin marketplace and per-user behavior tracking are deliberately out of scope.

## Where to start

| Change | Start here |
| --- | --- |
| New page or route | `app/w/[ws]/...`, `components/shell/nav-items.ts`, `scripts/screenshots.ts` |
| Ticket behavior | `lib/tickets/*`, `components/tickets/*` |
| Permissions | `lib/permissions/can.ts` (+ tests) |
| Database schema | `db/schema/*`, new migration in `db/migrations/*` |
| Auth and sessions | `lib/auth/*`, `app/api/auth/*` |
| AI features | `lib/ai/*`, `app/actions/ai.ts`, `components/projects/*` |
| UI styling | `components/ui/*`, `.claude/skills/design-system/SKILL.md` |
| Deployment | [Docker](docker.md), [Runbook](runbook.md) |
