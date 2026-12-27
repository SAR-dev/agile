# Architecture

Agile is a Next.js + TypeScript application backed by PostgreSQL 16 and S3-compatible object storage. A background worker processes queued jobs. Operators put an HTTPS proxy in front of the stack.

```text
Browser ──HTTPS/proxy──> Next.js app (pages, server actions, API routes)
                          ├── PostgreSQL (data, sessions, search, job queue)
                          ├── RustFS (private attachment storage)
                          └── Worker (pg-boss: email, cleanup, video)
```

In Docker, published ports bind to loopback; the proxy terminates TLS and forwards the app host to `127.0.0.1:4000`, `files.` to RustFS on `127.0.0.1:9000`, and `diagrams.` to draw.io on `127.0.0.1:8081`. See [Docker](docker.md) for the compose files and [Runbook](runbook.md) for operations.

## Repository map

| Path | Contents |
| --- | --- |
| `app/login`, `app/invite/[token]`, `app/auth/magic/[token]` | Sign-in and invite flows |
| `app/w/[ws]/...` | Workspace pages: tickets, board, backlog, wiki, reports, meetings, chat, settings |
| `app/account/...`, `app/admin/...` | Account settings and system-admin pages |
| `app/actions/*`, `app/api/*` | Server actions and route handlers |
| `components/*`, `lib/*` | UI components and domain logic |
| `db/schema/*`, `db/migrations/*` | Drizzle schema and SQL migrations |
| `worker.js`, `migrate.js`, `cli.js` | Worker entry, migration runner, bootstrap CLI |
| `tests/`, `e2e/` | Vitest and Playwright suites |
| `docs/` | Documentation |

## Request lifecycle

1. **Locale:** `getLocale()` resolves the locale from the user setting, cookie, `Accept-Language`, then English.
2. **Session:** `lib/auth/session.ts` reads `__Host-session`, hashes it and loads the user. Sessions with `mfa_pending` are restricted to the 2FA flow.
3. **Context:** `getCtx()` (`lib/permissions/ctx.ts`) builds the user's memberships and system role.
4. **Authorization:** `can()` / `assertCan()` (`lib/permissions/can.ts`) is the single gate. Workspace, project and wiki access is membership-based; system admins hold no workspace memberships and administer only `/admin`. Missing resources return 404 rather than revealing existence.
5. **Data access:** services scope every tenant query through the workspace and check permissions. Soft-deleted rows are filtered out on normal reads.
6. **Validation:** Zod schemas validate input at action, route and service boundaries.
7. **Mutations:** multi-row writes run in transactions; side effects (activity, notifications) are written afterwards, and pages are revalidated as needed.
8. **Protection:** state-changing routes check origin, sensitive auth endpoints are rate-limited, AI and saved-chat actions are rate-limited per user, and server logs use a fixed allowlist of properties (`lib/log-safe.ts`).

## Authentication and permissions

Accounts are created only by invitation or through `cli.js`. Sign-in uses a hashed, single-use, time-limited email code or magic link; optional TOTP 2FA has recovery codes.

| Scope | Access |
| --- | --- |
| Workspace | `owner` / `member` membership |
| Project | Open to workspace members unless `restricted` is on; listed users get `lead` / `member` / `viewer` |
| Wiki space | `none` / `view` / `edit` / `admin`, from space defaults plus explicit grants |
| System admin | `/admin` only; no workspace membership |
| Attachments | Checked against the parent object before upload and download |

The full decision tree is in [permission-tree.md](permission-tree.md).

## Data model

PostgreSQL 16 with `citext`, `pg_trgm` and generated `tsvector` columns. Schema files live in `db/schema/*`, migrations in `db/migrations/*`.

- **Identity:** users, sessions, login codes, invites, recovery codes, rate limits, OIDC links.
- **Workspaces:** workspaces, memberships, projects, statuses, ticket types, labels, custom fields, API tokens, integrations. `projects.chat_name` is the optional name of a project's AI assistant (1–30 characters; null means “AI chat”).
- **Tickets:** tickets, sprints, sprint history, comments, attachments, links, watchers, saved filters, worklogs.
- **Wiki:** spaces, pages, versions, drafts, comments, reactions, permissions, backlinks, templates.
- **Meetings:** meetings, attendees, action items.
- **Collaboration:** mentions, notifications, notification preferences.
- **Personal:** to-dos, day plan, team view, private notes.
- **Admin:** audit records, instance settings, announcements, pg-boss tables.

Database conventions: UUID primary keys; `citext` emails; `rank text COLLATE "C"` with `rankBetween()` (`lib/rank.ts`) for fractional ordering; `deleted_at` for tickets, comments, pages, page comments and attachments; `ON DELETE RESTRICT` for author and actor references; `set_updated_at()` trigger on mutable tables. Database-enforced rules include one active sprint per project, parent-type checks, reply-depth limits, same-space page parents and attachment single-parent checks.

## Core flows

### Comment threads

Root comments on tickets and wiki pages can be closed (`resolved_at`) and reopened by a reply. The default list returns open threads plus `closedCount`; closed threads are fetched on demand as a separate paged read. One root comment per object can be pinned as a summary; pinning locks the parent row so concurrent pins cannot collide, and closing or deleting a pinned comment unpins it. Ticket close, reopen, pin and unpin events are excluded from home and project activity feeds.

### Attachments

Uploads are two-phase: request a presigned URL, upload directly to object storage, then confirm (size, MIME and virus checks, mark ready). Downloads are permission-checked and return short-lived signed URLs.

### Sprints and board/backlog

Sprints can be created, started, completed and rolled over. Completion preserves history and moves unfinished work to the chosen target. Board and backlog use fractional ranks for moves.

### Wiki

Spaces hold nested pages with drafts, publish, version history and restore. Publishing merges conflicting edits when possible. Page-level permissions add to space access.

### Search and navigation

Postgres full-text search (`simple` configuration) plus trigram-backed `ILIKE` fallback for Japanese text. Ticket keys like `ENG-42` are looked up directly by project key and number. `⌘K` opens the command palette.

#### Mobile route policy

Agile is responsive on phones, not a mobile product. `lib/nav/mobile-policy.ts` holds the single list of desktop-only surfaces (admin, showcase, notes, print, drag-and-drop boards/backlogs/roadmaps/calendars, sprints, reports, settings, rich editors and wiki management). `proxy.ts` is the only enforcement point: when the `mobile` cookie (kept in sync by `MobileViewportSync` via `matchMedia`) or the `Sec-CH-Viewport-Width` client hint reports a viewport below 768px, blocked routes are rewritten to the shared `/desktop-only` notice, which preserves the original URL and offers a copy-link button. Auth, public and everyday read/capture routes stay open.

## Private notes

`/notes` is a single global notebook per user, outside every workspace. `notes` rows are scoped only by `user_id`, with a `rank text COLLATE "C"` fractional key for drag-and-drop ordering (`rankBetween`) and a plain-text twin `body_text` for list excerpts. The editor uses the `notes` capability preset: text and formatting only, with media, embeds and shared references forbidden in both the toolbar and `checkContentJson`. Rank changes take a per-user advisory lock, `updated_at` moves only when the title or body changes (it is the save's version check), and unsaved drafts live in the browser with the version they were typed over (`lib/notes/draft.ts`).

## Notifications and jobs

Notifications are stored in Postgres, pushed best-effort over SSE, and can trigger email or digest jobs. `worker.js` processes pg-boss jobs; serverless deployments use `/api/jobs/*` sweeps instead.

### AI and chat

Workspaces can configure one OpenAI-compatible provider; API keys are encrypted with AES-256-GCM. AI drafts are previewed before insertion.

Workspace chat lives at `/w/[ws]/chat`, with a full-screen view beside its history and a slide-over panel on project pages. A chat can belong to a project, a ticket, a wiki page or no project at all. A project lead or workspace owner can name a project's assistant (`projects.chat_name`); the chat UI, Markdown export and system prompt use it.

Context is assembled per question from the chat's subject (ticket details, comments, relatives and mentioning pages, or wiki page content, comments and linked pages) plus explicit `@` references, each filtered by the reader's access. Questions and replies are private to their author, saved as plain text, and kept for 90 days after the last message; up to 10 pinned chats per author are exempt from age and count limits. Chat files are private and stored in object storage.

## Inbound git events

`app/api/integrations/[provider]` verifies signatures, normalizes payloads (`lib/integrations/normalize.ts`), saves them idempotently (`lib/integrations/process.ts`), then runs automations.

Only the delivery that performs a merge triggers `pr.merged`. CI results are matched to links by commit SHA and recorded per check. Unlinking sets `ticket_dev_links.removed_at` so later events neither restore the link nor run automations. `integration_deliveries` retains the last 20 verified deliveries per endpoint.

## Installable app (PWA)

The app ships a manifest, icons and a minimal service worker. Workspace data is online-only: only content-hashed build assets and a static offline page are cached. The release version is stamped into `public/sw.js` by `scripts/release.sh`.

## Where to start

| Change | Start here |
| --- | --- |
| New page or route | `app/w/[ws]/...` and shell nav files |
| Ticket behavior | `lib/tickets/*`, `components/tickets/*` |
| Permissions | `lib/permissions/can.ts` (+ tests) |
| Database schema | `db/schema/*`, migrations |
| Auth and sessions | `lib/auth/*`, `app/api/auth/*` |
| Admin features | `app/admin/*`, `lib/admin/*` |
| UI styling | `components/ui/*` and `.claude/skills/design-system/SKILL.md` |
| AI features | `lib/ai/*`, `app/actions/ai.ts`, `components/projects/*` |
| Deployment | [Docker](docker.md), [Runbook](runbook.md) |

## Non-goals

Public sign-up, offline editing, real-time co-editing and native mobile apps are deliberately out of scope.
