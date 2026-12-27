# Architecture

This page explains how Agile is built and how a request moves through the app.

It's written for developers (and curious operators). If you're looking for setup steps, see [Run Docker](docker.md) and [Runbook](runbook.md). If you're using the product day to day, the [User guide](user-guide.md) is a better starting point.

> **Tip:** If a term is unfamiliar, the [Glossary](glossary.md) can help.

## Big picture

Agile is a web app built with **Next.js + TypeScript**.

- **PostgreSQL** stores app data (workspaces, tickets, wiki pages, sessions, jobs, etc.)
- **S3-compatible object storage** (RustFS in Docker) stores attachments
- A **worker process** handles background jobs (email, cleanup, video processing)
- An **operator-provided HTTPS proxy** (for example a [Cloudflare Tunnel](cloudflare.md)) sits in front as the public entry point

In Docker, this usually looks like:

```text
Browser ──HTTPS/proxy──> Next.js app (pages + server actions + API routes)
                          ├── PostgreSQL (data, sessions, search, job queue)
                          ├── RustFS (private attachment storage)
                          └── Worker (pg-boss jobs: email, cleanup, video)
```

## Runtime shape (what runs where)

- All published Compose ports bind to loopback. The HTTPS proxy terminates TLS and forwards:
  - the app host to `127.0.0.1:4000`
  - `files.` to RustFS on `127.0.0.1:9000` (presigned URLs must keep their exact path and `Host`)
  - `diagrams.` to the draw.io sidecar on `127.0.0.1:8081`
- **Next.js App Router** handles rendering and mutations:
  - Server Components read data
  - Server Actions (`app/actions/*`) handle most mutations
  - Route handlers (`app/api/*`) handle API endpoints and webhooks/jobs/auth callbacks
- **Worker** runs background jobs from the same image (email, digests/sweeps, cleanup, video processing)

> Note: Mailpit is for local development only. Production uses SMTP settings (when configured).

## Repo map (where to look)

| Path | What you'll find |
| --- | --- |
| `app/login`, `app/invite/[token]`, `app/auth/magic/[token]` | Sign-in and invite flows |
| `app/w/[ws]/...` | Main workspace/product pages (tickets, board, backlog, wiki, reports, meetings, settings, etc.) |
| `app/account/...`, `app/admin/...` | Account settings and system-admin pages |
| `app/actions/*`, `app/api/*` | Server actions and route handlers |
| `components/*` | UI and feature components |
| `lib/*` | Domain logic (auth, permissions, tickets, wiki, notifications, search, etc.) |
| `db/schema/*`, `db/migrations/*` | Drizzle schema and SQL migrations |
| `worker.js`, `migrate.js`, `cli.js` | Worker entry, migration runner, admin/bootstrap CLI |
| `scripts/*` | Dev/deploy/backup/release helper scripts |
| `tests/`, `e2e/` | Vitest and Playwright tests |
| `docs/` | Project documentation (including this page) |

## What happens during a request

Here's the typical flow when someone opens a page or performs an action.

### 1) Locale (language) is resolved
The app resolves the locale (user setting, cookie, `Accept-Language`, fallback to English) and loads the right message catalog.

### 2) Session is loaded
`lib/auth/session.ts` reads the session cookie (`__Host-session`), hashes it, and loads the user.

- Sessions are HttpOnly/Secure/SameSite=Lax.
- Sessions with `mfa_pending=true` are limited to the 2FA flow.

### 3) Request context is built
`getCtx()` (`lib/permissions/ctx.ts`) builds the request context (user, memberships, system role).

### 4) Permission checks happen in one place
`can()` / `assertCan()` (`lib/permissions/can.ts`) is the main authorization gate.

Important design rule:
- **Workspace/project/wiki access is membership-based.**
- **System admin is not a shortcut into workspace content.** It only applies to installation admin features (`/admin`); system admins hold no workspace memberships at all, so in the tenant plane they see exactly what an outsider sees.

### 5) Data is queried with workspace scoping
Services scope reads/writes to the correct workspace/project and apply permission checks.
Wiki reads also apply space/page access rules.

Soft-deleted rows are filtered out on normal read paths.

### 6) Input is validated
Zod schemas validate input at boundaries (actions/routes/services/env).

### 7) Mutations run safely
Multi-row writes run in transactions. Activity/notification side effects are written after the main write, and pages are revalidated as needed.

### 8) CSRF and rate limits
State-changing routes check origin, server actions use Next.js same-origin protections, and sensitive auth endpoints use rate limiting. AI calls and the saved-chat actions are rate limited per user. Errors are logged from a fixed list of properties (`lib/log-safe.ts`), so query values and prompts stay out of the server logs.

## Authentication model (high level)

- **Invitation-only**: no public sign-up route.
- **Passwordless sign-in**: email code or magic link.
- Codes/links are hashed, single-use, time-limited, and rate-limited.
- Optional **TOTP 2FA** + recovery codes.
- System-admin 2FA is optional (can be pre-enrolled via CLI or enabled by the admin).

For implementation details, see the code in `lib/auth/*` and the `auth-and-sessions` skill.

## Permissions model (high level)

| Scope | How access works |
| --- | --- |
| Workspace | `owner` / `member` membership |
| Project | Open to workspace members unless the `restricted` switch is on; listed users have a `lead` / `member` / `viewer` role |
| Wiki space | `none` / `view` / `edit` / `admin` (with space defaults + explicit grants) |
| System admin | Installation-wide admin only (`/admin`); admins hold no workspace membership |
| Attachments | Access is checked against the parent object before upload/download |

The key rule to remember: **always check permissions on the server**.

## Data model (quick tour)

The database is PostgreSQL 16 (with `citext`, `pg_trgm`, etc.). The schema lives in `db/schema/*` and SQL migrations in `db/migrations/*`.

Main areas:

- **Identity/auth**: users, sessions, login codes, invites, recovery codes, rate limits
- **Workspaces/projects/tickets**: workspaces, memberships, projects, tickets, sprints, labels, links, watchers, custom fields, saved filters
- **Wiki**: spaces, pages, versions, drafts, comments, reactions, permissions, backlinks
- **Meetings**: meetings, attendees, action items, reminders
- **Collaboration**: comments, mentions, notifications, preferences
- **Attachments/storage**: attachment records + object storage keys
- **Todos / Day plan**: personal planning data
- **Admin/audit/jobs**: admin audit records, instance settings, pg-boss job tables

## A few important domain flows

### Closing comment threads
Root comments on tickets and wiki pages can be closed (`resolved_at`, `resolved_by`); replying reopens the thread. The default list returns open threads plus `closedCount`; closed threads are a separate paged read, filtered in the database. The UI reads them only when the disclosure opens; wiki pages also receive the closed threads' text anchors, so inline markers stay and open their thread. Each ticket close, reopen, pin or unpin writes an ticket event (moving the pin or closing a pinned thread writes one), which the home and project activity feeds leave out.

### Pinned summaries
One root comment per ticket or page can be pinned (`pinned_at`, `pinned_by`): anyone with `ticket:edit` on tickets, space admins on wiki pages. The pinned thread is in neither the open nor the closed list; the first page returns it as `pinned`, and a `?comment=` link into it is flagged `focus.pinned`. Pinning locks the ticket or page row, so simultaneous pins cannot collide on the unique index. A closed thread cannot be pinned; closing or deleting a pinned comment unpins it. In the UI it renders once, above the list, in the shared `PinnedComment` block; the client filters its id out of the lists it already holds, and on the wiki keeps an unpinned or displaced thread on screen by fetching it by id. The plan and later phases are in `docs/reports/comment-threads-plan.md`.

### Attachments
Uploads use a two-phase flow:
1. request a presigned upload
2. upload directly to object storage
3. confirm the upload (size/type checks, mark ready)

Downloads are permission-checked and use short-lived signed URLs.

### Sprints and board/backlog
Sprints support create/start/complete/rollover. Completion preserves history and moves unfinished work based on the chosen target.

Board and backlog ordering uses fractional ranks for smooth moves.

### Wiki
Wiki supports spaces, nested pages, drafts, publish, version history, restore, comments, reactions, labels, and page-level permissions.

Publishing uses merge/conflict-aware logic so unrelated edits can combine safely.

### Search and navigation
Search uses Postgres full-text search plus fallback matching (useful for Japanese text). The command palette (`⌘K`) provides quick navigation and search.

### Notifications and background jobs
Notifications are stored in the DB, pushed live via SSE (best effort), and can also trigger email/digest jobs.

The worker processes queued jobs (email, cleanup, digests/sweeps depending on mode, video processing).

### Project AI chat
`POST /api/projects/chat` accepts only the new question and a browser-chosen chat id. The server saves the question (`lib/ai/chat-history.ts`), loads the last 10 messages from `ai_chats` / `ai_chat_messages` as context, streams the reply and saves it when the stream ends, including the partial text of a stopped or failed reply. The instructions (`buildProjectChatPrompt`) let the model answer general questions from its own knowledge, while facts about the project come only from the project data. Replies are capped by `CHAT_MAX_TOKENS`, apart from the lower cap for drafts. Retrying reuses the saved question. Sending the latest question's id with different text is an edit: in one transaction the question is rewritten and its old reply removed. The empty chat's greeting is picked in the browser from fixed lines (`lib/ai/welcome.ts`), with no model call. A question may carry up to three uploaded files (`ai_chat_files`). The browser uploads with a presigned PUT, then confirms: the server checks size, type and virus scan, keeps the text of text files and PDFs (`lib/ai/chat-pdf.ts`), or re-encodes an image (`lib/ai/chat-image.ts`). PDFs are only accepted and sent when `workspace_ai_settings.allow_pdf_uploads` is on, and images when `supports_images` is.

Every history call is filtered by user, workspace and project and needs `ai:use` plus current project access; another person's chat is "not found". A person keeps 50 chats per project, and 50 without a project. Chats are deleted 90 days after the last message (`lib/jobs/cleanup-sql.mjs`), or in the same transaction that ends the author's workspace membership. Up to 10 pinned chats (`ai_chats.pinned_at`) are exempt from the 50 and the 90 days, not from removal with the membership. Chats can be filed in the author's own folders, shared across the workspace (`ai_chat_folders`; deleting one unfiles its chats) and carry an emoji. Renaming, pinning, moving and emoji leave `updated_at` alone. Which folders are closed is remembered in the browser; no chat content is stored there. A store in the workspace layout (`ProjectChatStoreProvider`) keeps each project's current chat, drafts and pending files, so they survive moving around the workspace, and a reply keeps streaming meanwhile. `ProjectChatProvider` in the project layout shows that project's part of the store, so the top bar panel and the full screen view show the same chat. In the database, `ai_chats.project_id` and `ai_chat_folders.project_id` may be null, and `ai_chats` can name the ticket or wiki page it is about (`subject_kind`, `subject_id`). A chat is created with its subject, which the server accepts only for a ticket of the chat's project or a published page the author may read, and it keeps it until the author removes it. A page chat takes the space's project when the author may use AI there (`lib/ai/page-chat.ts`), and no project otherwise; a chat without a project reads no project data. Each question then sends `buildTicketContext` (`lib/ai/ticket-context.ts`) in place of the project data: the ticket, its comments, parent, children, linked tickets and wiki excerpts, in that order of priority, one link deep, each checked against the reader's access. A page chat sends `buildPageContext` (`lib/ai/page-context.ts`) instead: the page, its open comment threads, child pages, linked pages and mentioned tickets, under the same rules. A chat whose ticket was deleted or moved to another project, or whose page was archived, deleted or closed to the author, is hidden. The ticket page, the side panel and the wiki page mount their own `ProjectChatProvider` for that project, or for none. The full screen view (`ShellFullScreen`) hides the sidebar and page without unmounting them. It is also the route `/w/[ws]/chat` (the old `/p/[key]/chat` redirects there). Its history comes from `listWorkspaceChats`, which returns the author's chats from no project and from every project where they may use AI; row actions run against the chat's own project, and opening a chat of another project switches the view to it first.

## Inbound git events

`app/api/integrations/[provider]` verifies the signature, parses the payload (`lib/integrations/normalize.ts`), saves it (`lib/integrations/process.ts`), then runs automations.

- A failed save answers with an error and releases the delivery receipt, so the same delivery can be sent again. Writes are idempotent.
- Only the delivery that performs a merge triggers `pr.merged`.
- CI results (GitHub check runs and statuses, GitLab pipelines) are matched to links by commit sha. Each check is stored separately in `detail.checkRuns`: any failure shows "Checks failed" until that check passes or new commits arrive. Results are only recorded on links that already exist (or PRs/MRs the event names), so a result that arrives before the PR is opened is not copied onto it.
- Unlinking sets `ticket_dev_links.removed_at`. The row stays so later events neither restore the link nor run automations for it.
- `integration_deliveries` keeps the last 20 verified deliveries per endpoint.

## Frontend structure (high level)

- App shell/layout is shared across workspace/account/admin areas.
- Navigation state is URL-driven in many places (filters, tabs, views), which makes pages linkable.
- Client state is used for drafts/local UI state; server state is refreshed after mutations.
- The UI follows the Warm Paper design system.

## Installable app (PWA)

Agile is installable as a PWA.

Important choices:
- **Online-only for workspace data** (no offline caching of private pages/data)
- Service worker caches only safe/static assets and the offline page
- Manifest/icons/service worker are shipped with the app

This keeps installs convenient without storing private workspace content on devices.

## Configuration and secrets

- Runtime env is parsed/validated in `lib/env.ts`.
- See the repository's `docs/env.md` for the full environment variable reference (kept in the repo, not in the public `/docs` list).
- Never commit real secrets (`.env*`, `secrets/`, credentials).

## Testing and CI (developer notes)

- `pnpm test` runs Vitest (real Postgres, no DB mocks)
- `pnpm e2e` runs Playwright specs (local-only in this workflow)
- CI covers lint/typecheck/tests/build/image checks (see repo workflows)

## Where to start when changing something

| Change | Start here |
| --- | --- |
| New page/route | `app/w/[ws]/...` and shell nav files |
| Ticket behavior | `lib/tickets/*`, `components/tickets/*` |
| Permissions | `lib/permissions/can.ts` (+ tests) |
| DB/schema | `db/schema/*` + migrations |
| Auth/session | `lib/auth/*`, `app/api/auth/*` |
| Admin features | `app/admin/*`, `lib/admin/*` |
| UI styling | `components/ui/*` and design-system skill |
| AI features | `lib/ai/*`, `app/actions/ai.ts`, `components/ai/*` |
| Deploy/ops | [Run Docker](docker.md), [Runbook](runbook.md) |

## Non-goals (by design)

Some things are intentionally out of scope right now, including public signup, offline editing, real-time co-editing, and native mobile apps. A project-scoped AI chat assistant (board slide-over panel and full-page `/w/[ws]/chat` view) is available when a workspace configures an OpenAI-compatible provider.
