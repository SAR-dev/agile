# Lightweight Jira + Wiki: Final Project Plan

**Stack:** Next.js (full-stack) + PostgreSQL | **Team:** solo developer | **Hosting:** self-hosted with Docker
**Estimated timeline:** 17-21 weeks with AI (about 19.5 planned); 14-17 weeks for the core without Phase 10
**Revision 2:** Biome replaces ESLint/Prettier, shadcn/ui is the component base, and the database design is finalized (section 5).
**Revision 3:** the app is invitation only; email and name are required at registration (section 4, Phase 1, Phase 2).
**Revision 4:** AI assistant added (section 4 "AI Assistant Design", new Phase 10, AI tables in section 5). Hardening is now Phase 11.
**Revision 5:** the project is built with an AI model; added section 13 (AI-assisted build workflow, project skills, `CLAUDE.md`), and a "Skills" line on every phase.
**Revision 6:** added context and code-intelligence tools for the AI model (graphify, Serena, Context7, Repomix, hooks, subagents) in sections 13.8 and 13.9.

---

## 1. Product Summary

A compact, Slack-dense, light-theme project tracker with Jira-style boards and sprints plus a Confluence-style wiki.

**Core features**

- Passwordless email login (6-digit code / magic link) with optional TOTP 2FA and recovery codes
- **Invitation-only access:** no public signup; people join only through an emailed invite, and registration requires an email (fixed by the invite) and a name
- Workspaces, members, roles (owner, member), invites by email
- Projects with keys (e.g. `ENG`), issues, types (Epic / Story / Task / Bug / Subtask), parent and child hierarchy
- Linked issues (blocks, relates to, duplicates)
- Comments with one-level replies, @mentions, file uploads, inline images
- Sprints (one active per project), backlog, sprint board, complete-sprint flow
- Board (kanban) and list views with filters, search, command palette
- Wiki: spaces, nested page tree, versions, inline and page comments, issue chips and backlinks, templates
- Notifications (in-app + email), watchers, activity log
- **AI assistant** (opt-in per workspace, suggest-only): smart issue creation, writing help, summaries, duplicate detection, epic breakdown, natural-language filters, ask-the-workspace Q&A, sprint planning and retro drafts, meeting notes to issues

**Explicitly out of MVP:** real-time co-editing, custom workflows, roadmaps, advanced reports, third-party integrations, dark mode, SSO.

---

## 2. Decisions Locked In

| Area                 | Decision                                                                                                                                      |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Sprints              | One active sprint per project                                                                                                                 |
| Hierarchy            | Fixed: Epic → Story/Task/Bug → Subtask                                                                                                        |
| Replies              | One level only                                                                                                                                |
| Statuses             | Fixed: To do, In progress, Done (custom columns later)                                                                                        |
| Files                | S3-compatible storage (RustFS, self-hosted) via presigned URLs                                                                                |
| Theme                | Light only, one set of tokens                                                                                                                 |
| Wiki editing         | Last-write-wins with conflict warning; Yjs co-editing later                                                                                   |
| Search               | Postgres full-text search across issues and pages                                                                                             |
| Registration         | Invitation only. Email comes from the invite (read-only), name is required (1-80 chars)                                                       |
| Who can invite       | Workspace owners only (a "members can invite" setting comes later)                                                                            |
| Workspace creation   | Server admin via CLI; no self-service creation in the MVP                                                                                     |
| AI                   | Suggest-only (a human confirms every change), off by default, enabled per workspace by an owner; Anthropic API by default, provider swappable |
| Linting / formatting | Biome (replaces ESLint and Prettier)                                                                                                          |
| UI components        | shadcn/ui (Radix + Tailwind, components copied into the repo)                                                                                 |

---

## 3. Tech Stack

| Layer                | Choice                                                                                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework            | Next.js (App Router) + TypeScript                                                                                                                    |
| UI                   | shadcn/ui (Radix primitives + Tailwind), Lucide icons, Inter font, Sonner toasts, shadcn Calendar and Data Table (TanStack Table)                    |
| Editor               | TipTap (comments, issue descriptions, wiki pages)                                                                                                    |
| Drag and drop        | dnd-kit                                                                                                                                              |
| Command palette      | shadcn/ui Command (built on cmdk)                                                                                                                    |
| Data fetching        | Server Actions + route handlers, TanStack Query for client caching                                                                                   |
| Validation           | Zod (shared between client and server)                                                                                                               |
| ORM / migrations     | Drizzle ORM + drizzle-kit                                                                                                                            |
| Database             | PostgreSQL 16                                                                                                                                        |
| Auth                 | Custom: email codes, DB-backed sessions, `otplib` for TOTP                                                                                           |
| Background jobs      | `pg-boss` (Postgres-backed queue, no Redis needed)                                                                                                   |
| Email                | Nodemailer over SMTP (your own server or any provider)                                                                                               |
| File storage         | RustFS (S3 API, https://rustfs.com)                                                                                                                  |
| AI                   | Vercel AI SDK with the Anthropic provider (swappable for any OpenAI-compatible endpoint, e.g. a local Ollama); structured outputs validated with Zod |
| Embeddings / vectors | pgvector inside Postgres; embedding model via Voyage AI or a local model (Claude has no embeddings endpoint)                                         |
| Reverse proxy / TLS  | Caddy (automatic HTTPS)                                                                                                                              |
| Lint / format        | Biome (one tool, `biome ci` in CI); `tsc --noEmit` for types                                                                                         |
| Tests                | Vitest (unit), Playwright (e2e for auth and key flows)                                                                                               |
| Observability        | Pino logs, optional Sentry or GlitchTip (self-hosted)                                                                                                |

---

## 4. Architecture

```
Browser ──HTTPS──> Caddy ──> Next.js app (web + API)
                               ├── PostgreSQL (data, sessions, FTS, job queue)
                               ├── RustFS (attachments)
                               └── Worker process (pg-boss: emails, digests, cleanup)
```

**Docker Compose services:** `caddy`, `app`, `worker` (same image, different command), `postgres` (use the `pgvector/pgvector:pg16` image), `rustfs` (image `rustfs/rustfs`), and optionally `ollama` if you want fully local models.

**Suggested repo layout**

```
/app            routes (auth, w/[workspace]/..., api)
/components/ui  shadcn/ui components (owned by the repo, tuned for density)
/components     feature components
/lib            auth, permissions, email, storage, search, ai, utils
/db             schema, migrations, seed
/jobs           pg-boss job handlers
/emails         email templates
/tests          unit + e2e
/docker         Dockerfile, compose, Caddyfile
biome.json      lint + format config
components.json shadcn/ui config
CLAUDE.md       instructions for the AI model (stack, commands, rules)
.claude/skills/ project skills, one folder with a SKILL.md per topic
```

**Cross-cutting rules**

- Every query is scoped by workspace; one `can(user, action, resource)` permission helper is used everywhere
- All input validated with Zod at the boundary
- Soft-delete for comments and pages; audit-style `issue_events` for issues
- Issue numbers per project are allocated in a transaction (`projects.next_issue_number`)

---

### Access Model: Invitation Only

There is no public signup. A user record can only be created by accepting an invite (or by the bootstrap CLI, which issues the same kind of invite).

**Registration (new person)**

1. A workspace owner enters an email address and a role. An invite row is created and an email with a link `/invite/{token}` is sent.
2. The invitee opens the link. The page shows the workspace, the inviter and the email (read-only), and asks for a **name** (required).
3. On submit, one transaction creates the `users` row (email from the invite, name from the form), the `memberships` row, marks the invite accepted, and creates a session. No separate email verification is needed because the link was delivered to that mailbox.
4. The user lands in the workspace. Optional 2FA can be enabled later in settings.

**Joining another workspace (existing user)**

- The invite page asks the user to sign in with an email code, then adds the membership and marks the invite accepted.

**Login (returning user)**

- Email, then 6-digit code, then TOTP if 2FA is on. If the email is not registered, the UI shows the same message ("If this email is registered, we sent a code") and nothing is sent.

**Bootstrap**

- The server admin runs `cli create-workspace --name "Acme" --owner-email you@acme.com --owner-name "Your Name"`. It creates the workspace, the owner and a one-time setup link that is emailed to the owner.

**Removing people**

- Owners can remove a member (membership deleted, sessions for that workspace ended). A user with no memberships cannot log in. Deactivating a user (`deactivated_at`) blocks login everywhere.

---

### AI Assistant Design

**Principles**

1. **Suggest, never act.** AI output is always shown as a preview (accept, edit, discard). The model has no write tools; only the user's own click performs a change.
2. **Opt-in and transparent.** Off by default. A workspace owner enables it in settings, which shows a clear note that the relevant text is sent to the configured AI provider. Individual features can be switched off.
3. **Permission-aware.** Anything sent to the model (including search results for Q&A) is filtered by what the requesting user may see. Issue and page text is treated as untrusted input (prompt-injection safe: no write tools, outputs validated with Zod, rendered through the normal sanitizer).
4. **Cheap by default.** A fast, low-cost model handles small tasks (classification, field suggestions, rewriting); a stronger model handles summaries, planning and Q&A. Models are set by environment variables. Results are cached by source hash, input size is capped, and each workspace has a monthly token budget.
5. **Degrades gracefully.** If AI is off, over budget, or the provider is down, the rest of the app is unaffected and the AI buttons simply hide or show a short message.
6. **Provider-agnostic.** All calls go through one `lib/ai` layer, so the provider or model can change without touching features. The API key lives only in server environment variables or Docker secrets.

**Feature catalog**

| #   | Feature                           | Where it appears                                                 | What it does                                                                                                                                             | Model tier          |
| --- | --------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 1   | **Smart create**                  | Quick-create dialog                                              | Paste rough notes, a bug report or an email; get a proposed title, description, type, priority and labels (or several issues). User edits, then creates. | Fast                |
| 2   | **Writing help**                  | Editor `/ai` menu and selection toolbar (issues, comments, wiki) | Improve, shorten, fix grammar, change tone, continue writing, translate (e.g. English and Japanese), draft acceptance criteria.                          | Fast                |
| 3   | **Summaries and "catch me up"**   | Issue header, long threads                                       | TL;DR of description, comments and activity; "what changed since I last looked". TL;DR is cached by source hash.                                         | Strong              |
| 4   | **Field suggestions**             | Create and edit dialogs                                          | Suggested labels, type and priority shown as chips the user can accept.                                                                                  | Fast                |
| 5   | **Duplicate and related finder**  | On create, plus a "Similar issues" panel                         | Finds similar issues using embeddings; one click to link as `relates` or `duplicates`.                                                                   | Embeddings          |
| 6   | **Epic and story breakdown**      | Child issues section                                             | Suggests child issues with titles and short descriptions; user ticks the ones to create.                                                                 | Strong              |
| 7   | **Natural-language filters**      | Search bar, board and list filters                               | "My open bugs in this sprint" becomes ordinary filter chips (a validated filter object, never raw SQL).                                                  | Fast                |
| 8   | **Ask the workspace**             | Command palette ("Ask")                                          | Q&A over issues and wiki pages with cited sources; read-only; uses hybrid full-text plus vector search.                                                  | Strong + embeddings |
| 9   | **Estimate hints**                | Estimate field                                                   | Shows how similar completed issues were estimated and how long they took. Hint only.                                                                     | Embeddings          |
| 10  | **Sprint planning assistant**     | Start-sprint dialog                                              | Suggests backlog items that fit capacity (from recent velocity); flags blocked, oversized or unestimated issues.                                         | Strong              |
| 11  | **Sprint report and retro draft** | Complete-sprint dialog                                           | Writes a sprint summary (done, carried over, notable blockers) and can create a retro page from the wiki template.                                       | Strong              |
| 12  | **Meeting notes to issues**       | Wiki page toolbar                                                | Extracts action items, previews them as issues (assignee from @mentions), creates the chosen ones with a backlink to the page.                           | Strong              |
| 13  | **Page helpers**                  | Wiki page toolbar                                                | Page TL;DR, draft a page from an outline or template, "explain this selection".                                                                          | Strong              |

**Technical shape**

- Text features stream through route handlers (server-sent events). Structured features return validated JSON.
- **Embeddings pipeline:** on issue or page save, a debounced `pg-boss` job re-embeds only if the content hash changed. Pages are chunked by heading (about 500 tokens per chunk). A backfill CLI command embeds existing content.
- **Retrieval:** hybrid ranking that combines Postgres full-text rank with vector similarity (reciprocal rank fusion), then filtered by access (workspace, space access) before anything reaches the model.
- **Usage control:** every call writes a row to `ai_requests` (tokens, feature, status; no prompt or output text). Budget and per-user rate limits are checked before each call.
- **UI conventions:** a small sparkle icon marks AI actions; generated text carries an "AI draft" lozenge until edited and accepted; suggestions appear in an inline preview with Accept, Edit and Discard.

---

## 5. Database Design (Final)

### 5.1 Conventions

- **PostgreSQL 16** with extensions `citext`, `pg_trgm`, `vector` (pgvector); `gen_random_uuid()` is built in.
- **Primary keys:** `uuid` default `gen_random_uuid()`. Join tables use composite PKs. `issue_events` uses `bigint generated always as identity`.
- **Timestamps:** `timestamptz`, default `now()`. Every table has `created_at`; mutable tables also have `updated_at` (maintained by a shared trigger).
- **Emails:** `citext`, stored lowercase.
- **Rich text:** `jsonb` (TipTap JSON) plus a plain-text twin column (`*_text`) used for search and previews.
- **Ordering:** `rank text COLLATE "C"` using fractional indexing (insert between two neighbours without renumbering). One `rank` per issue is used for backlog, sprint and board order (board columns just filter by status).
- **Enums:** native Postgres enums (Drizzle `pgEnum`).
- **Deletes:** users are deactivated, never deleted. Issues, comments, pages and attachments are soft-deleted (`deleted_at`). Deleting a workspace or project cascades. Author and actor foreign keys are `ON DELETE RESTRICT`.
- **Secrets:** high-entropy tokens (sessions, invites, magic links) are stored as SHA-256 hashes. Six-digit codes are stored as HMAC-SHA256 (server secret + email) and protected by an attempt limit.
- **Migrations:** `drizzle-kit` for tables; generated columns, triggers and partial indexes live in hand-written SQL migrations.
- **Access model (MVP):** every workspace member can access every project. Roles are workspace-level only (`owner`, `member`). Spaces add their own access level (5.3, wiki).

### 5.2 Enums

| Enum                | Values                                                                                                                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `workspace_role`    | `owner`, `member`                                                                                                                                                                                |
| `issue_type`        | `epic`, `story`, `task`, `bug`, `subtask`                                                                                                                                                        |
| `issue_status`      | `todo`, `in_progress`, `done`                                                                                                                                                                    |
| `issue_priority`    | `highest`, `high`, `medium`, `low`, `lowest`                                                                                                                                                     |
| `link_type`         | `blocks`, `relates`, `duplicates`                                                                                                                                                                |
| `sprint_state`      | `planned`, `active`, `completed`                                                                                                                                                                 |
| `sprint_outcome`    | `completed`, `incomplete_to_backlog`, `incomplete_to_sprint`, `removed`                                                                                                                          |
| `issue_event_type`  | `created`, `field_changed`, `status_changed`, `assigned`, `sprint_changed`, `parent_changed`, `label_added`, `label_removed`, `link_added`, `link_removed`, `comment_added`, `attachment_added`  |
| `space_access`      | `none`, `view`, `edit`, `admin`                                                                                                                                                                  |
| `mention_source`    | `issue`, `comment`, `page`, `page_comment`                                                                                                                                                       |
| `notification_type` | `assigned`, `mentioned`, `replied`, `commented`, `status_changed`, `page_commented`                                                                                                              |
| `star_target`       | `project`, `space`                                                                                                                                                                               |
| `attachment_status` | `pending`, `ready`                                                                                                                                                                               |
| `digest_frequency`  | `off`, `daily`                                                                                                                                                                                   |
| `ai_feature`        | `smart_create`, `writing_help`, `summary`, `field_suggestions`, `duplicates`, `breakdown`, `nl_filter`, `ask`, `estimate_hint`, `sprint_plan`, `sprint_report`, `meeting_actions`, `page_helper` |
| `embedding_source`  | `issue`, `page`                                                                                                                                                                                  |

### 5.3 Tables

#### Identity and sessions

**`users`**

| Column                 | Type        | Notes                                           |
| ---------------------- | ----------- | ----------------------------------------------- |
| id                     | uuid        | PK                                              |
| email                  | citext      | NOT NULL, UNIQUE                                |
| name                   | text        | NOT NULL, 1-80 chars, collected at registration |
| avatar_key             | text        | storage key, nullable                           |
| totp_secret_enc        | text        | AES-GCM encrypted, nullable                     |
| totp_enabled           | boolean     | default false                                   |
| totp_last_used_step    | bigint      | prevents TOTP code replay                       |
| last_login_at          | timestamptz |                                                 |
| deactivated_at         | timestamptz |                                                 |
| created_at, updated_at | timestamptz |                                                 |

**`user_settings`**: `user_id` (PK, FK users, cascade), `timezone` text default `'UTC'`, `email_digest` digest_frequency default `off`.

**`notification_prefs`**: `user_id` (FK), `type` notification_type, `in_app` boolean default true, `email` boolean default true. PK `(user_id, type)`. Missing rows mean defaults.

**`login_codes`**

| Column     | Type        | Notes                                                                                                               |
| ---------- | ----------- | ------------------------------------------------------------------------------------------------------------------- |
| id         | uuid        | PK                                                                                                                  |
| email      | citext      | not an FK; a row is only created for registered, active users, and the API response is identical for unknown emails |
| code_hash  | text        | HMAC of the 6-digit code                                                                                            |
| token_hash | text        | UNIQUE, for the magic link                                                                                          |
| expires_at | timestamptz | created + 10 minutes                                                                                                |
| used_at    | timestamptz | single use                                                                                                          |
| attempts   | smallint    | default 0, locked at 5                                                                                              |
| ip         | inet        |                                                                                                                     |
| created_at | timestamptz |                                                                                                                     |

Indexes: `(email, created_at desc)`, `(expires_at)` for cleanup.

**`recovery_codes`**: `id`, `user_id` (FK, cascade), `code_hash`, `used_at`, `created_at`. Index `(user_id)`.

**`sessions`**

| Column         | Type        | Notes                                                             |
| -------------- | ----------- | ----------------------------------------------------------------- |
| id             | uuid        | PK                                                                |
| user_id        | uuid        | FK users, cascade                                                 |
| token_hash     | text        | UNIQUE                                                            |
| mfa_pending    | boolean     | true after email code, until TOTP is passed (only when 2FA is on) |
| expires_at     | timestamptz |                                                                   |
| last_seen_at   | timestamptz | updated at most once per few minutes                              |
| user_agent, ip | text, inet  | shown in "active sessions"                                        |
| revoked_at     | timestamptz |                                                                   |
| created_at     | timestamptz |                                                                   |

Index: `(user_id) WHERE revoked_at IS NULL`. A session with `mfa_pending = true` may only call the 2FA verification endpoint.

**`rate_limits`**: `key` text PK (e.g. `login:ip:1.2.3.4`), `count` int, `window_start` timestamptz. Cleaned by a job.

#### Workspaces

**`workspaces`**: `id`, `slug` citext UNIQUE, `name`, `icon_key`, `created_by` (FK users), `created_at`, `updated_at`.

**`memberships`**: `workspace_id` (FK, cascade), `user_id` (FK), `role` workspace_role, `invited_by` (FK users, nullable), `joined_at`. PK `(workspace_id, user_id)`. Index `(user_id)`. Rule (app-level): a workspace always keeps at least one owner.

**`invites`**: `id`, `workspace_id` (FK, cascade), `email` citext, `role`, `token_hash` UNIQUE, `invited_by` (FK users), `expires_at` (created + 7 days), `accepted_at`, `accepted_by` (FK users, nullable), `revoked_at`, `created_at`. Partial UNIQUE `(workspace_id, email) WHERE accepted_at IS NULL AND revoked_at IS NULL`.

#### Projects, labels, stars

**`projects`**: `id`, `workspace_id` (FK, cascade), `key` varchar(10) (uppercase letters and digits, CHECK `key ~ '^[A-Z][A-Z0-9]{1,9}$'`), `name`, `description`, `lead_id` (FK users, nullable), `next_issue_number` int NOT NULL default 1, `archived_at`, `created_at`, `updated_at`. UNIQUE `(workspace_id, key)`.

**`labels`**: `id`, `project_id` (FK, cascade), `name`, `color` (hex), `created_at`. UNIQUE `(project_id, name)`.

**`stars`**: `user_id` (FK), `target_type` star_target, `target_id` uuid, `created_at`. PK `(user_id, target_type, target_id)`. (Polymorphic on purpose; cleaned up in the delete code paths.)

#### Sprints

**`sprints`**

| Column                   | Type         | Notes                                                          |
| ------------------------ | ------------ | -------------------------------------------------------------- |
| id                       | uuid         | PK                                                             |
| project_id               | uuid         | FK projects, cascade                                           |
| name                     | text         | NOT NULL                                                       |
| goal                     | text         |                                                                |
| start_date, end_date     | date         | set when the sprint is started; CHECK `end_date >= start_date` |
| state                    | sprint_state | default `planned`                                              |
| started_at, completed_at | timestamptz  |                                                                |
| created_at, updated_at   | timestamptz  |                                                                |

Indexes: `(project_id, state)`. **Partial UNIQUE `(project_id) WHERE state = 'active'`** enforces one active sprint per project.

**`sprint_issue_history`**

| Column          | Type           | Notes                                       |
| --------------- | -------------- | ------------------------------------------- |
| id              | uuid           | PK                                          |
| sprint_id       | uuid           | FK sprints, cascade                         |
| issue_id        | uuid           | FK issues, cascade                          |
| added_at        | timestamptz    |                                             |
| removed_at      | timestamptz    | null while the issue is still in the sprint |
| outcome         | sprint_outcome | null while open                             |
| estimate_at_add | numeric(5,1)   | for accurate points reporting               |
| estimate_at_end | numeric(5,1)   |                                             |

Indexes: `(sprint_id)`, `(issue_id)`. Partial UNIQUE `(sprint_id, issue_id) WHERE removed_at IS NULL`.

#### Issues

**`issues`**

| Column                             | Type             | Notes                                                                   |
| ---------------------------------- | ---------------- | ----------------------------------------------------------------------- |
| id                                 | uuid             | PK                                                                      |
| project_id                         | uuid             | FK projects, cascade                                                    |
| number                             | int              | per-project sequence; UNIQUE `(project_id, number)`; key = `KEY-number` |
| type                               | issue_type       | NOT NULL, default `task`                                                |
| parent_id                          | uuid             | FK issues (self), nullable, `ON DELETE RESTRICT`                        |
| title                              | varchar(255)     | NOT NULL                                                                |
| description_json                   | jsonb            | TipTap JSON                                                             |
| description_text                   | text             | plain text for search                                                   |
| status                             | issue_status     | default `todo`                                                          |
| priority                           | issue_priority   | default `medium`                                                        |
| assignee_id                        | uuid             | FK users, nullable                                                      |
| reporter_id                        | uuid             | FK users, NOT NULL                                                      |
| sprint_id                          | uuid             | FK sprints, nullable (null = backlog), `ON DELETE SET NULL`             |
| estimate                           | numeric(5,1)     | story points                                                            |
| due_date                           | date             |                                                                         |
| rank                               | text COLLATE "C" | fractional index                                                        |
| resolved_at                        | timestamptz      | set by trigger when status becomes `done`                               |
| search_vector                      | tsvector         | generated, see 5.6                                                      |
| created_at, updated_at, deleted_at | timestamptz      |                                                                         |

Check constraints:

- `type <> 'epic' OR parent_id IS NULL`
- `type <> 'subtask' OR parent_id IS NOT NULL`
- `parent_id <> id`

Indexes:

- `(project_id, sprint_id, rank)` for backlog and board
- `(project_id, status) WHERE deleted_at IS NULL`
- `(assignee_id) WHERE deleted_at IS NULL`
- `(parent_id)`
- `(sprint_id)`
- GIN `(search_vector)`
- GIN trigram on `title` (palette and fuzzy search)

**`issue_labels`**: `issue_id` (FK, cascade), `label_id` (FK, cascade). PK `(issue_id, label_id)`. Index `(label_id)`.

**`issue_links`**

| Column          | Type        | Notes                                               |
| --------------- | ----------- | --------------------------------------------------- |
| id              | uuid        | PK                                                  |
| source_issue_id | uuid        | FK issues, cascade                                  |
| target_issue_id | uuid        | FK issues, cascade                                  |
| type            | link_type   | stored once; the inverse label is derived in the UI |
| created_by      | uuid        | FK users                                            |
| created_at      | timestamptz |                                                     |

Constraints: CHECK `source_issue_id <> target_issue_id`; UNIQUE `(source_issue_id, target_issue_id, type)`; for symmetric links CHECK `type <> 'relates' OR source_issue_id < target_issue_id` (canonical order prevents A-B and B-A duplicates). Indexes: `(target_issue_id)`.
Meaning: `A blocks B` is stored as source A, target B. "Is blocked by" is read from the `target` side.

**`issue_watchers`**: `issue_id` (FK, cascade), `user_id` (FK), `created_at`. PK `(issue_id, user_id)`. Index `(user_id)`.

**`issue_events`** (activity log)

| Column     | Type             | Notes                                                |
| ---------- | ---------------- | ---------------------------------------------------- |
| id         | bigint           | identity PK                                          |
| issue_id   | uuid             | FK issues, cascade                                   |
| actor_id   | uuid             | FK users                                             |
| type       | issue_event_type |                                                      |
| payload    | jsonb            | e.g. `{"field":"priority","from":"low","to":"high"}` |
| created_at | timestamptz      |                                                      |

Index: `(issue_id, id desc)`.

#### Comments, mentions, reactions, attachments

**`comments`** (issue comments)

| Column                | Type        | Notes                                                            |
| --------------------- | ----------- | ---------------------------------------------------------------- |
| id                    | uuid        | PK                                                               |
| issue_id              | uuid        | FK issues, cascade                                               |
| author_id             | uuid        | FK users                                                         |
| parent_comment_id     | uuid        | FK comments, nullable; replies must point to a top-level comment |
| body_json             | jsonb       |                                                                  |
| body_text             | text        |                                                                  |
| edited_at, deleted_at | timestamptz | soft delete keeps the thread shape ("comment deleted")           |
| created_at            | timestamptz |                                                                  |

Indexes: `(issue_id, created_at)`, `(parent_comment_id)`.

**`comment_reactions`**: `comment_id` (FK, cascade), `user_id` (FK), `emoji` text, `created_at`. PK `(comment_id, user_id, emoji)`.

**`mentions`** (one table for all mention sources)

| Column      | Type           | Notes                                          |
| ----------- | -------------- | ---------------------------------------------- |
| id          | uuid           | PK                                             |
| source_type | mention_source |                                                |
| source_id   | uuid           | id of the issue, comment, page or page comment |
| user_id     | uuid           | mentioned user (FK)                            |
| created_at  | timestamptz    |                                                |

UNIQUE `(source_type, source_id, user_id)`. Index `(user_id, created_at desc)`. Written at save time by diffing the set of mentions in the editor JSON; only newly added mentions trigger notifications.

**`attachments`**

| Column                 | Type              | Notes                                        |
| ---------------------- | ----------------- | -------------------------------------------- |
| id                     | uuid              | PK                                           |
| workspace_id           | uuid              | FK workspaces, cascade (for quotas and auth) |
| uploader_id            | uuid              | FK users                                     |
| issue_id               | uuid              | FK issues, nullable                          |
| comment_id             | uuid              | FK comments, nullable                        |
| page_id                | uuid              | FK pages, nullable                           |
| filename               | text              | original name (sanitized)                    |
| mime_type              | text              | verified server-side on confirm              |
| size_bytes             | bigint            | CHECK `<= 26214400` (25 MB)                  |
| storage_key            | text              | UNIQUE, e.g. `ws/{workspace_id}/{uuid}`      |
| status                 | attachment_status | `pending` until the upload is confirmed      |
| created_at, deleted_at | timestamptz       |                                              |

CHECK `num_nonnulls(issue_id, comment_id, page_id) <= 1`. Indexes: `(issue_id)`, `(comment_id)`, `(page_id)`, `(workspace_id)`, and `(created_at) WHERE status = 'pending'` for orphan cleanup. Workspace storage usage is `SUM(size_bytes)` over this table.

#### Wiki

**`spaces`**: `id`, `workspace_id` (FK, cascade), `key` varchar(10), `name`, `description`, `icon`, `default_access` space_access default `edit` (what ordinary workspace members get; CHECK `default_access <> 'admin'`), `archived_at`, `created_by`, `created_at`, `updated_at`. UNIQUE `(workspace_id, key)`.
Workspace owners are always admins of every space.

**`space_members`**: `space_id` (FK, cascade), `user_id` (FK), `access` space_access (view, edit or admin). PK `(space_id, user_id)`. Overrides `default_access` for that user.

**`pages`**

| Column                  | Type             | Notes                                                       |
| ----------------------- | ---------------- | ----------------------------------------------------------- |
| id                      | uuid             | PK                                                          |
| space_id                | uuid             | FK spaces, cascade                                          |
| parent_id               | uuid             | FK pages (self), nullable; must be in the same space        |
| title                   | text             | NOT NULL                                                    |
| rank                    | text COLLATE "C" | order among siblings                                        |
| current_version_id      | uuid             | FK page_versions, nullable until first publish (deferrable) |
| content_text            | text             | plain text of the current version, for search               |
| search_vector           | tsvector         | generated, see 5.6                                          |
| created_by              | uuid             | FK users                                                    |
| created_at, updated_at  | timestamptz      |                                                             |
| archived_at, deleted_at | timestamptz      |                                                             |

Indexes: `(space_id, parent_id, rank)`, GIN `(search_vector)`, GIN trigram on `title`. CHECK `parent_id <> id`. Cycles are prevented in the move endpoint (reject if the new parent is a descendant), checked with a recursive CTE.

**`page_versions`**: `id`, `page_id` (FK, cascade), `version_number` int, `title`, `content_json` jsonb, `author_id` (FK users), `message` text, `created_at`. UNIQUE `(page_id, version_number)`. Immutable rows. Diffs are computed on read.

**`page_drafts`** (autosave, one per user per page): `page_id` (FK, cascade), `user_id` (FK), `base_version_id` (FK page_versions), `title`, `content_json`, `updated_at`. PK `(page_id, user_id)`. Deleted on publish.

**`page_comments`**

| Column                            | Type              | Notes                                                       |
| --------------------------------- | ----------------- | ----------------------------------------------------------- |
| id                                | uuid              | PK                                                          |
| page_id                           | uuid              | FK pages, cascade                                           |
| parent_comment_id                 | uuid              | FK page_comments, one level of replies                      |
| author_id                         | uuid              | FK users                                                    |
| body_json, body_text              | jsonb, text       |                                                             |
| anchor_json                       | jsonb             | null for page-level comments; otherwise `{from, to, quote}` |
| anchor_version_id                 | uuid              | version the anchor was created against                      |
| resolved_at, resolved_by          | timestamptz, uuid |                                                             |
| edited_at, deleted_at, created_at | timestamptz       |                                                             |

Indexes: `(page_id, created_at)`.

**`page_issue_refs`**: `page_id` (FK, cascade), `issue_id` (FK, cascade), `created_at`. PK `(page_id, issue_id)`. Index `(issue_id)` for the "Mentioned in" backlink. Replaced on each publish.

**`page_templates`**: `id`, `workspace_id` (nullable; null = built-in), `name`, `description`, `content_json`, `is_builtin` boolean, `created_by`, `created_at`. Built-ins (meeting notes, sprint retro, spec, decision record) are seeded by migration.

#### Notifications

**`notifications`**

| Column                                         | Type              | Notes                                               |
| ---------------------------------------------- | ----------------- | --------------------------------------------------- |
| id                                             | uuid              | PK                                                  |
| user_id                                        | uuid              | recipient, FK users                                 |
| actor_id                                       | uuid              | FK users, nullable                                  |
| workspace_id                                   | uuid              | FK workspaces, cascade                              |
| type                                           | notification_type |                                                     |
| issue_id, comment_id, page_id, page_comment_id | uuid              | nullable references for deep links                  |
| payload                                        | jsonb             | snapshot (e.g. status from/to, excerpt)             |
| read_at                                        | timestamptz       |                                                     |
| email_pending                                  | boolean           | true if the user's prefs want email; set by the app |
| emailed_at                                     | timestamptz       | set by the worker                                   |
| created_at                                     | timestamptz       |                                                     |

Indexes: `(user_id, created_at desc)`, `(user_id) WHERE read_at IS NULL`, `(created_at) WHERE email_pending`.

#### AI

**`ai_settings`**: `workspace_id` (PK, FK workspaces, cascade), `enabled` boolean default false, `embeddings_enabled` boolean default false, `disabled_features` ai_feature[] default `{}`, `monthly_token_budget` bigint (null = unlimited), `updated_by` (FK users), `updated_at`. No row means AI is off.

**`ai_requests`** (usage log; no prompt or output text is stored)

| Column                      | Type        | Notes                                                         |
| --------------------------- | ----------- | ------------------------------------------------------------- |
| id                          | uuid        | PK                                                            |
| workspace_id                | uuid        | FK workspaces, cascade                                        |
| user_id                     | uuid        | FK users                                                      |
| feature                     | ai_feature  |                                                               |
| model                       | text        | model id used                                                 |
| input_tokens, output_tokens | int         |                                                               |
| latency_ms                  | int         |                                                               |
| status                      | text        | CHECK in `ok`, `error`, `blocked_budget`, `blocked_rate`      |
| issue_id, page_id           | uuid        | nullable, for context only (no FK, so logs survive deletions) |
| accepted                    | boolean     | whether the user applied the suggestion (quality metric)      |
| rating                      | smallint    | -1 or 1, optional thumbs                                      |
| created_at                  | timestamptz |                                                               |

Indexes: `(workspace_id, created_at)` (monthly budget = `SUM(input_tokens + output_tokens)` for the month), `(user_id, created_at)` for rate limits.

**`ai_summaries`** (cache)

| Column       | Type        | Notes                                                   |
| ------------ | ----------- | ------------------------------------------------------- |
| id           | uuid        | PK                                                      |
| workspace_id | uuid        | FK workspaces, cascade                                  |
| target_type  | text        | CHECK in `issue`, `page`, `sprint`                      |
| target_id    | uuid        |                                                         |
| kind         | text        | e.g. `tldr`, `sprint_report`                            |
| content_text | text        |                                                         |
| source_hash  | text        | hash of the inputs; a mismatch means the cache is stale |
| model        | text        |                                                         |
| created_by   | uuid        | FK users, nullable                                      |
| created_at   | timestamptz |                                                         |

UNIQUE `(target_type, target_id, kind)`; replaced when `source_hash` changes. A cached summary is only returned to users who can access the target. "Catch me up" is computed on demand and not cached (it depends on the user's last visit).

**`embeddings`**

| Column                 | Type             | Notes                                                                                 |
| ---------------------- | ---------------- | ------------------------------------------------------------------------------------- |
| id                     | uuid             | PK                                                                                    |
| workspace_id           | uuid             | FK workspaces, cascade                                                                |
| source_type            | embedding_source |                                                                                       |
| source_id              | uuid             | issue or page id (polymorphic, cleaned up by the delete code paths and a nightly job) |
| chunk_index            | smallint         | 0 for issues, per heading chunk for pages                                             |
| content_hash           | text             | skip re-embedding when unchanged                                                      |
| embedding              | vector(1024)     | dimension set by the chosen model; changing models means re-embedding                 |
| model                  | text             |                                                                                       |
| created_at, updated_at | timestamptz      |                                                                                       |

UNIQUE `(source_type, source_id, chunk_index)`. Indexes: HNSW `(embedding vector_cosine_ops)`, btree `(workspace_id)`. Chunk text is not stored: it is re-read from the source row at query time, which keeps access checks authoritative. Search results are joined back to `issues` or `pages` and filtered by access before use.

#### Search and jobs

- No separate search tables. Search uses the generated `search_vector` columns and trigram indexes (5.6).
- The queue lives in the `pgboss` schema, which `pg-boss` creates and manages itself.

### 5.4 Relationship Overview

```mermaid
erDiagram
  users ||--o{ memberships : "joins"
  workspaces ||--o{ memberships : "has"
  workspaces ||--o{ projects : "contains"
  workspaces ||--o{ spaces : "contains"
  projects ||--o{ issues : "has"
  projects ||--o{ sprints : "has"
  projects ||--o{ labels : "has"
  sprints ||--o{ issues : "holds"
  sprints ||--o{ sprint_issue_history : "records"
  issues ||--o{ issues : "parent of"
  issues ||--o{ issue_links : "source / target"
  issues ||--o{ issue_events : "logs"
  issues ||--o{ comments : "has"
  comments ||--o{ comments : "replies"
  issues ||--o{ attachments : "has"
  spaces ||--o{ pages : "has"
  pages ||--o{ pages : "parent of"
  pages ||--o{ page_versions : "has"
  pages ||--o{ page_comments : "has"
  pages }o--o{ issues : "page_issue_refs"
  users ||--o{ notifications : "receives"
  users ||--o{ sessions : "has"
```

### 5.5 Rules Enforced in the Database

| Rule                                                             | Mechanism                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project key format                                               | CHECK on `projects.key`                                                                                                                                                                                                                             |
| One active sprint per project                                    | Partial unique index on `sprints`                                                                                                                                                                                                                   |
| Epics have no parent, subtasks always have one                   | CHECK constraints on `issues`                                                                                                                                                                                                                       |
| Parent type and project rules                                    | Trigger `issues_validate_parent`: story, task and bug may only have an epic parent; subtasks may only have a story, task or bug parent; parent must be in the same project. Because depth is capped at three levels by type, cycles are impossible. |
| `resolved_at` follows status                                     | Trigger sets it when `status` becomes `done` and clears it otherwise                                                                                                                                                                                |
| No self-links, no duplicate links, canonical order for `relates` | CHECK and UNIQUE on `issue_links`                                                                                                                                                                                                                   |
| Replies are one level deep and in the same issue                 | Trigger `comments_validate_reply` (same for `page_comments`): parent must have `parent_comment_id IS NULL` and the same `issue_id` / `page_id`                                                                                                      |
| Page parent in the same space                                    | Trigger `pages_validate_parent`                                                                                                                                                                                                                     |
| Attachment belongs to at most one parent                         | CHECK with `num_nonnulls`                                                                                                                                                                                                                           |
| Upload size cap                                                  | CHECK on `attachments.size_bytes`                                                                                                                                                                                                                   |
| `updated_at` maintenance                                         | Shared `set_updated_at()` trigger                                                                                                                                                                                                                   |

Rules kept in application code (with tests): label belongs to the issue's project; subtasks move with their parent's sprint; at least one owner per workspace; sprint completion; permission checks.

### 5.6 Search Setup

Generated columns (hand-written migration). The `simple` configuration is used so the setup stays language-neutral:

```sql
ALTER TABLE issues ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
  setweight(to_tsvector('simple', coalesce(description_text, '')), 'B')
) STORED;
CREATE INDEX issues_search_idx ON issues USING gin (search_vector);
CREATE INDEX issues_title_trgm_idx ON issues USING gin (title gin_trgm_ops);

ALTER TABLE pages ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
  setweight(to_tsvector('simple', coalesce(content_text, '')), 'B')
) STORED;
CREATE INDEX pages_search_idx ON pages USING gin (search_vector);
CREATE INDEX pages_title_trgm_idx ON pages USING gin (title gin_trgm_ops);
```

- Issue keys such as `ENG-42` are resolved by a direct lookup (`projects.key` + `issues.number`), not by full-text search.
- Postgres full-text search does not split Japanese text into words. If you will write Japanese content, rely on the trigram indexes for substring matching, and consider the PGroonga extension later.

### 5.7 Key Transactions

1. **Create issue:** in one transaction, `UPDATE projects SET next_issue_number = next_issue_number + 1 WHERE id = $1 RETURNING next_issue_number - 1`, then insert the issue with that number, a rank after the last issue in the target list, an `issue_events` row, and watcher rows for the reporter and assignee.
2. **Reorder (drag and drop):** compute a new `rank` between the two neighbours; if no gap is left, rebalance the affected list in the same transaction.
3. **Move issue between sprint and backlog:** update `issues.sprint_id`, close the open `sprint_issue_history` row (`removed_at`, outcome `removed`), open a new one if the target is a sprint, move subtasks with their parent, write `issue_events`.
4. **Start sprint:** set `state = 'active'`, dates and `started_at`. The partial unique index rejects a second active sprint.
5. **Complete sprint:** in one transaction, for each issue in the sprint: if `done`, close its history row with outcome `completed`; otherwise close it with `incomplete_to_backlog` or `incomplete_to_sprint`, update `issues.sprint_id`, and open a new history row for the next sprint when applicable. Then set the sprint to `completed` with `completed_at`.
6. **Save with mentions:** diff the mention set in the saved JSON against `mentions`, insert new rows, delete removed ones, create notifications only for new mentions, and add new mentionees as watchers (issues only).
7. **Publish wiki page:** the client sends `base_version_id`. If it differs from `pages.current_version_id`, return a conflict. Otherwise insert `page_versions` (`version_number = max + 1`), update `pages` (`current_version_id`, `title`, `content_text`), replace `page_issue_refs` and `mentions`, and delete the author's draft.
8. **Upload:** create a `pending` attachment and a presigned URL; on confirm, verify size and MIME type in storage, attach it to its parent and set `status = 'ready'`. A cleanup job removes `pending` rows older than 24 hours together with their objects.

### 5.8 Deliberately Left Out of the Schema (Post-MVP)

Project-level permissions, custom workflows and statuses, custom fields, issue types per project, workspace-level 2FA enforcement flag, SSO identities, API tokens and webhooks, page-level permissions, real-time collaboration state (Yjs documents), and reaction support on page comments.

---

## 6. Phases

Each phase ends with a working, deployable increment. Estimates assume one full-time developer.

### Phase 0: Foundation and Infrastructure (1 week)

**Goal:** a running skeleton, deployable from day one.

**Skills:** `project-conventions`, `testing`, `deploy-selfhost`

**Tasks**

- Init Next.js + TypeScript, Biome (lint + format; enable the `next` and `react` rule domains), Tailwind, path aliases
- Optional pre-commit hook (lefthook) running `biome check --staged`
- Docker Compose: Postgres (pgvector image from the start), RustFS, app, worker, Caddy; `.env` handling and secrets
- Drizzle setup, first migration, seed script
- pg-boss worker process and a test job
- SMTP email sending with a template system (React Email or MJML) and a local mail catcher (Mailpit) for dev
- CI: `biome ci`, typecheck (`tsc --noEmit`), unit tests, Docker build
- Deploy the empty app to your server over HTTPS
- Write `CLAUDE.md` and the first project skills (`project-conventions`, `testing`, `deploy-selfhost`); set up the tools in sections 13.5 and 13.8 (Context7 and the Biome and safety hooks first). Remaining skills are written at the start of the phase that first needs them (about half a day each, inside the phase estimates)

**Done when:** pushing to main builds an image and a "hello" page is live over TLS; a test email arrives in Mailpit; `CLAUDE.md` and the first skills are committed and a fresh AI session can run lint, typecheck and tests from them.

---

### Phase 1: Authentication (1.5 weeks)

**Goal:** Slack-style passwordless login with optional 2FA.

**Skills:** `auth-and-sessions` (write first), `db-schema-drizzle`, `testing`

**Tasks**

- Login page: email → 6-digit code input with auto-advance (also supports magic link)
- Code rules: 10-minute expiry, single use, hashed at rest, max 5 attempts, resend cooldown
- Sessions: HTTP-only, Secure, SameSite=Lax cookie; DB-backed; list active sessions; "sign out of all devices"
- **Invitation-only registration** (no public signup route):
  - `/invite/[token]` shows the workspace name, the inviter, and the invited email (read-only, cannot be changed)
  - The invitee must enter a name (required, trimmed, 1-80 characters); the account, membership and session are created in one transaction (the invite link proves control of the mailbox)
  - Invite is rejected if expired, revoked, already used, or the account is deactivated; the token is single use
  - An existing user opening an invite to another workspace signs in with an email code first, then is added to that workspace
- **Bootstrap CLI** for the first workspace: `cli create-workspace --name --owner-email --owner-name` creates the workspace and owner and emails a one-time setup link (same flow as an invite)
- Login only sends codes to registered, active users with at least one membership
- Avatar is optional and can be set later in settings
- Optional 2FA in account settings:
  - TOTP setup with QR code and confirmation code
  - 8-10 recovery codes, shown once, stored hashed
  - Login flow: email code, then TOTP (or recovery code)
  - Disable 2FA (requires a fresh code)
- Rate limiting by IP and email (Postgres-backed counters)
- Neutral responses: requesting a code for an unregistered email looks identical to success, but no email is sent (no account enumeration)
- Encrypt TOTP secrets with an app-level key

**Done when:** an invited user can register (email fixed, name required) and log in; an uninvited email cannot get in and learns nothing about which emails exist; enabling 2FA changes the login flow; recovery codes work once each; Playwright e2e covers all paths.

---

### Phase 2: Design System, Workspaces and Projects (1.5 weeks)

**Goal:** the app shell and multi-tenant structure.

**Skills:** `shadcn-ui-density` (write first), `permissions`, `frontend-design`

**Tasks**

- Initialize shadcn/ui (`components.json`); map the design tokens (section 7) onto shadcn's CSS variables in `:root` only and delete the `.dark` block; Inter font, 13px base
- Add shadcn components: Button, Input, Select, Avatar, Popover, Dialog, Dropdown Menu, Tooltip, Sonner, Tabs, Command, Calendar, Sheet, Table, Sidebar
- Retune them to the compact spec (28-32px controls, 3-4px radius, 13px text); shadcn defaults are airier
- Build the few custom pieces on top: Lozenge, Priority icon, Issue key chip, Empty state
- App shell: 48px dark rail, 232px collapsible sidebar, 40px top bar
- Workspace switcher, settings, member list, roles (workspaces are created by the CLI; no create-workspace button)
- Invite UI (owners only): invite by email with a role, bulk paste of several emails, pending invites list with resend and revoke, 7-day expiry, per-workspace daily invite limit; remove a member (revokes their sessions for that workspace)
- Projects: create with key, settings, archive
- Permission helper and tests
- Component showcase page for review

**Done when:** the bootstrapped owner can invite a teammate who registers with a name through the emailed link, and create a project; permissions block cross-workspace access.

---

### Phase 3: Issues Core (2 weeks)

**Goal:** full issue lifecycle without boards yet.

**Skills:** `db-schema-drizzle`, `permissions`, `editor-tiptap` (write first), `shadcn-ui-density`

**Tasks**

- Create issue (quick-create dialog, `C` shortcut), edit inline, delete/archive
- Types, priority, status, assignee, labels, estimate, due date
- Parent and child: epics → issues → subtasks, with server-side validation (no cycles, no cross-project parents, subtasks cannot have children)
- Child list with progress bar and "Add child"; breadcrumb on children
- TipTap description editor
- Issue detail as right-side panel plus full-page route
- `issue_events` activity log and activity tab
- Watchers; auto-watch on create, assign, comment
- Basic issue list page
- Once the repo has real structure (roughly 30 or more source files), trial graphify and Serena as described in section 13.8

**Done when:** issues can be created, nested, edited and tracked; invalid hierarchy is rejected; activity history is accurate.

---

### Phase 4: Comments, Replies, Mentions, Notifications (1.5 weeks)

**Goal:** Slack-like discussion on issues.

**Skills:** `editor-tiptap`, `permissions`

**Tasks**

- Comment thread with one-level replies, edit, soft delete (owner/admin can delete any)
- Slack-style comment layout with hover toolbar
- `@` mention autocomplete (workspace members), stored in `comment_mentions` on save; also in descriptions
- Notifications table, bell dropdown, unread count, mark read
- Email notifications via the worker for assignment, mention, reply, and status change on watched issues
- User notification preferences (email on/off per type) and optional daily digest

**Done when:** mentioning someone creates an in-app notification and an email; replies stay one level deep; preferences are respected.

---

### Phase 5: Attachments (1 week)

**Goal:** uploads on issues and comments.

**Skills:** `permissions`, `db-schema-drizzle`

**Tasks**

- RustFS bucket setup (private), presigned PUT upload from the browser
- Limits: 25 MB per file, blocked executable extensions, MIME sniffing on confirm
- Upload via button, drag-and-drop, and paste into the editor; inline images; file list with size and uploader
- Download through a permission check, then a short-lived signed URL
- Delete attachment; orphan cleanup job
- Quotas per workspace (simple counter)

**Done when:** images paste inline in comments, files attach to issues, unauthorized users cannot fetch files.

---

### Phase 6: Linked Issues (0.5 week)

**Goal:** relationships between issues.

**Skills:** `db-schema-drizzle`, `permissions`

**Tasks**

- `issue_links` with types: blocks / is blocked by, relates to, duplicates / is duplicated by
- "Link issue" dialog with search; grouped display on issue detail
- Block self-links and duplicates; allow cross-project within a workspace
- "Blocked" badge on cards and rows when an unresolved blocker exists
- Link events in the activity log

**Done when:** links appear on both issues with the correct inverse labels, and blocked badges update when blockers are resolved.

---

### Phase 7: Wiki (2.5 weeks)

**Goal:** Confluence-style docs integrated with issues.

**Skills:** `editor-tiptap`, `permissions`, `frontend-design`

**Tasks**

- Spaces (create, key, settings, view/edit/admin permissions)
- Page tree in the sidebar with drag-to-reorder and nesting
- Page editor (TipTap): headings, tables, code blocks, callouts, task lists, images, 760px reading column, optional outline
- Autosave drafts and explicit publish; version history with diff and restore
- Edit-conflict warning (compare base version on save)
- Page comments: page-level and inline (anchored to selected text), replies, mentions, resolve
- Issue integration: paste `ENG-42` to render a live status chip; "Create issue from selection"; `page_issue_refs` backlinks shown on the issue as "Mentioned in"
- Templates: meeting notes, sprint retro, spec, decision record
- Page attachments reuse Phase 5
- Archive and restore pages

**Done when:** a team can write, nest, version, and comment on pages; issue chips and backlinks work in both directions.

---

### Phase 8: Sprints and Backlog (2 weeks)

**Goal:** full sprint management.

**Skills:** `sprints-and-ranking` (write first), `db-schema-drizzle`

**Tasks**

- Sprint CRUD (name, goal, dates); states `planned → active → completed`; enforce one active sprint per project
- Backlog page: collapsible sprint sections plus backlog, 32px rows, drag issues between sections (fractional ranking via `rank`)
- Start sprint dialog (dates, goal)
- Complete sprint flow: list unfinished issues, move to backlog or next sprint, record `sprint_issue_history`
- Subtasks follow the parent's sprint by default
- Story point totals per sprint
- Sprint summary: completed vs incomplete issues and points
- Burndown chart (simple, computed from history); can slip to post-MVP if time is tight

**Done when:** a full cycle works: plan, start, work, complete, with correct rollover and a summary.

---

### Phase 9: Board, List Views, Search and Command Palette (1.5 weeks)

**Goal:** the daily-driver views.

**Skills:** `sprints-and-ranking`, `shadcn-ui-density`, `frontend-design`

**Tasks**

- Kanban board for the active sprint (drag between columns updates status; optimistic updates)
- Cards (about 64px): key, title, avatar, priority, points, blocked badge
- Quick filters: assignee, label, type, epic, text
- List view with sortable columns, saved filters, group by
- Global search (Postgres FTS across issues and pages) with `⌘K` command palette: jump to issue, page, project, or action
- Keyboard shortcuts: `C` create, `/` search, `G then B` go to board, `E` edit, `Esc` close
- Starred projects and spaces

**Done when:** board and list handle a few thousand issues smoothly; search returns issues and pages in under 200 ms.

---

### Phase 10: AI Assistant (3 weeks)

**Goal:** useful, safe, opt-in AI that saves typing and finds things, without ever changing data on its own. Ships in three slices so each is usable on its own.

**Skills:** `ai-features` (write first), `permissions`, `testing`

**10a. Foundation and quick wins (1 week)**

- `lib/ai` provider layer (Vercel AI SDK, Anthropic by default, OpenAI-compatible option); model names and keys from env; fast and strong tiers
- `ai_settings`, `ai_requests`, budget and rate-limit checks, owner settings page with the data-sharing notice and per-feature switches
- Streaming route handler plus structured-output helper (Zod)
- Shared UI: sparkle action button, preview card (Accept, Edit, Discard), "AI draft" lozenge
- Features 1-4: smart create, writing help (including translation), summaries and "catch me up", field suggestions

**10b. Embeddings and retrieval (1 week)**

- `vector` extension migration, `embeddings` table, HNSW index
- Embedding provider setting (Voyage AI or local); debounced `pg-boss` embed jobs; chunking for pages; backfill CLI; nightly orphan cleanup
- Hybrid search (full-text plus vector, reciprocal rank fusion) with access filtering
- Features 5-9: duplicate and related finder, epic breakdown, natural-language filters, ask-the-workspace Q&A with citations, estimate hints

**10c. Sprint and wiki intelligence (1 week)**

- `ai_summaries` cache
- Features 10-13: sprint planning assistant (velocity from `sprint_issue_history`), sprint report and retro draft, meeting notes to issues, page helpers
- Usage page for owners (tokens per feature and per month, acceptance rate)

**Quality and safety tasks**

- Small evaluation set (about 30 fixtures) run with Vitest: schema validity, key fields present, no crash on empty or huge inputs
- Prompt-injection tests (issue text that tries to give the model orders must not cause any write or leak)
- Permission tests: a user cannot get content from a space or workspace they cannot access via Q&A, similar issues, or cached summaries
- Budget exhaustion and provider outage behaviour: the app keeps working

**Done when:** an owner can enable AI, create an issue from pasted notes, see duplicates before creating, get a thread summary, ask a question and get cited answers, plan and close a sprint with generated suggestions and a retro page; usage is logged and the budget stops further calls when exceeded.

---

### Phase 11: Hardening, Deployment and Launch (1.5 weeks)

**Goal:** safe to run for real users.

**Skills:** `deploy-selfhost`, `auth-and-sessions`, `permissions`, `testing`

**Tasks**

- Security review: CSRF protection on mutations, security headers (CSP), cookie flags, upload validation, authorization tests for every route
- Rate limits on all sensitive endpoints
- AI review: injection and permission tests green, budget and rate limits verified, API key not exposed to the client bundle
- Automated Postgres backups (`pg_dump` nightly + WAL optional) and RustFS bucket backup, **tested restore**
- Log rotation, health check endpoint, uptime monitoring, error tracking
- Production Compose file, zero-downtime-ish deploys (build, migrate, restart), documented runbook
- Email deliverability: SPF, DKIM, DMARC on the sending domain
- Performance pass: indexes, N+1 checks, pagination everywhere
- Empty states, error pages, loading skeletons, accessibility pass (focus rings, labels, contrast)
- E2E suite for critical flows: login + 2FA, create issue, comment with mention, sprint complete, wiki edit
- Seed demo workspace and short user guide

**Done when:** a restore from backup is proven, e2e passes in CI, and the app runs on your server with HTTPS, monitoring, and backups.

---

## 7. Design Spec

**Principles:** dense but not cramped; light only; Jira-familiar layouts; keyboard-first; flat and quiet (borders over shadows; color only for status, priority, primary action).

**App shell:** 48px dark rail (workspace switcher, Issues, Wiki, Notifications, Profile) | 232px collapsible context sidebar | 40px top bar (breadcrumb, `⌘K` search, Create, avatar).

**Density**

| Element       | Value                              |
| ------------- | ---------------------------------- |
| Body font     | Inter 13px; 12px meta; 11px labels |
| Headings      | 20 / 16 / 14px, weight 600         |
| List row      | 32px (28px compact)                |
| Sidebar item  | 28px                               |
| Board card    | about 64px                         |
| Spacing scale | 2, 4, 8, 12, 16, 24 px             |
| Radius        | 3px controls, 4px cards            |
| Icons         | Lucide 16px, 1.5px stroke          |

**Light tokens**

| Token                               | Value                             |
| ----------------------------------- | --------------------------------- |
| bg                                  | `#FFFFFF`                         |
| bg-subtle                           | `#F7F8F9`                         |
| bg-hover                            | `#F1F2F4`                         |
| border                              | `#DCDFE4`                         |
| text                                | `#172B4D`                         |
| text-muted                          | `#626F86`                         |
| primary                             | `#0C66E4`                         |
| rail                                | `#1D2125`                         |
| danger                              | `#C9372C`                         |
| status (To do / In progress / Done) | `#DCDFE4` / `#CFE1FD` / `#BAF3DB` |

**shadcn/ui token mapping** (set in `globals.css` under `:root`, no `.dark`)

| shadcn variable                       | Our token        |
| ------------------------------------- | ---------------- |
| `--background`, `--card`, `--popover` | bg               |
| `--foreground`, `--card-foreground`   | text             |
| `--muted`, `--secondary`              | bg-subtle        |
| `--muted-foreground`                  | text-muted       |
| `--accent`                            | bg-hover         |
| `--border`, `--input`                 | border           |
| `--primary`, `--ring`                 | primary          |
| `--destructive`                       | danger           |
| `--sidebar` / `--sidebar-foreground`  | bg-subtle / text |
| rail (custom)                         | rail             |
| `--radius`                            | 4px              |

**AI in the UI**

- One small sparkle icon (Lucide `Sparkles`) marks every AI action; AI never appears as a chat sidebar taking up space
- AI output is shown in a bordered preview block with Accept / Edit / Discard; accepted text becomes ordinary content
- "AI draft" lozenge (bg-subtle, text-muted) on unaccepted generated text; no special colors
- Ask-the-workspace lives in the command palette, answers show cited issue and page chips

**Key screens:** board with subtle-gray columns; backlog with collapsible sprint sections; issue detail as a ~60% right-side panel (left: content, right: field list); Slack-style comments with one-level indented replies; wiki page with a 760px column and margin comment markers; single-card login with 6-digit input.

---

## 8. Security Checklist

- Hash login codes, recovery codes, invite tokens, and session tokens; never store them raw
- Encrypt TOTP secrets at rest
- Constant-time comparisons for codes
- Rate limit and lock out on repeated failures; generic error messages
- No public signup endpoint exists; invite tokens are hashed, single use, expire in 7 days, and can be revoked
- Invited email is bound to the invite and cannot be edited at registration
- Rate limit invite sending (per owner and per workspace) to prevent the app being used to spam email
- Authorization check on every read and write, scoped by workspace
- Sanitize rich text on render; strict CSP
- Signed, short-lived file URLs; type and size validation on upload
- Secrets only in env or Docker secrets; never in the repo
- Dependency updates and `npm audit` in CI
- AI: API keys only in server env or Docker secrets; AI off by default per workspace; retrieval and summaries filtered by the user's access; issue and page text treated as untrusted (no write tools, validated outputs); prompts and outputs not logged, only token counts; per-user rate limits and a workspace token budget

---

## 9. Self-Hosting Operations

- **Server:** 2 vCPU / 4 GB RAM is enough to start; add swap
- **Backups:** nightly `pg_dump` and RustFS bucket sync to a second location (another server or object storage); monthly restore test
- **Updates:** `docker compose pull && up -d` after migrations; keep the previous image tagged for rollback
- **Monitoring:** health endpoint plus an external uptime check; disk-space alerts (uploads and DB growth)
- **Email:** use a reputable SMTP relay if deliverability is a problem; always set SPF, DKIM, DMARC
- **AI:** the server needs outbound HTTPS to the AI provider (or the embedding provider); for fully private operation run Ollama in Compose and point `lib/ai` at it (needs more RAM, and a GPU for larger chat models). Watch provider spend with the usage page and set a provider-side spend limit as well

---

## 10. Timeline Summary

| Phase | Scope                               | Weeks    |
| ----- | ----------------------------------- | -------- |
| 0     | Foundation and infrastructure       | 1        |
| 1     | Authentication and 2FA              | 1.5      |
| 2     | Design system, workspaces, projects | 1.5      |
| 3     | Issues core and hierarchy           | 2        |
| 4     | Comments, mentions, notifications   | 1.5      |
| 5     | Attachments                         | 1        |
| 6     | Linked issues                       | 0.5      |
| 7     | Wiki                                | 2.5      |
| 8     | Sprints and backlog                 | 2        |
| 9     | Board, list, search, palette        | 1.5      |
| 10    | AI assistant                        | 3        |
| 11    | Hardening and launch                | 1.5      |
|       | **Total**                           | **19.5** |

A solo build realistically lands at **17-21 weeks** with the AI phase (about 14-17 weeks for the core alone). This is longer than the earlier rough guess because it now includes the wiki, the design system, and proper hardening. If you need an earlier usable version, ship after **Phase 6 plus the board from Phase 9** as an internal alpha (about 10 weeks), then add the wiki and sprints.

**Suggested cut order if time runs short:** AI features 9, 12 and 13 first, then burndown chart, digest emails, saved filters, wiki templates, inline page comments.

---

## 11. Risks and Mitigations

| Risk                                                                                   | Mitigation                                                                                                                                |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Scope creep from Jira and Confluence parity                                            | Stick to this MVP list; log extras in a post-MVP backlog                                                                                  |
| Rich-text editor complexity (mentions, inline comments, issue chips)                   | Build one shared TipTap setup in Phase 3 and extend it                                                                                    |
| Drag-and-drop ordering bugs                                                            | Use fractional ranking from the start; write tests for reorder logic                                                                      |
| Email deliverability                                                                   | Configure SPF, DKIM, DMARC early; test with real inboxes in Phase 0                                                                       |
| Data loss on self-hosting                                                              | Automated backups plus a tested restore in Phase 10                                                                                       |
| Permission leaks across workspaces                                                     | Central `can()` helper, workspace-scoped queries, authorization tests                                                                     |
| AI cost runaway                                                                        | Fast model by default, caching by source hash, input caps, per-workspace monthly budget, provider-side spend limit                        |
| Prompt injection through issue or page text                                            | No write tools, preview-and-confirm for every change, validated structured outputs, sanitized rendering                                   |
| Private data sent to a third party                                                     | Opt-in per workspace with clear notice, per-feature switches, option to use a local model through an OpenAI-compatible endpoint           |
| Wrong or invented AI answers                                                           | Cited sources in Q&A, "AI draft" labels, human accept step, small evaluation set                                                          |
| AI-written code that looks right but is subtly wrong (auth, permissions, sprint logic) | Project skills with explicit rules, tests before moving on, mandatory human review of high-risk code (section 13), small commits per task |
| Model drifts from the plan or invents its own conventions                              | `CLAUDE.md` plus project skills loaded every session; update them whenever a mistake repeats                                              |
| Too many AI tools bloat context or add supply-chain risk                               | Adopt tools one at a time per section 13.9, keep only those that measurably help, pin versions, read install steps                        |
| Invite link forwarded to the wrong person                                              | Single use, 7-day expiry, revocable, owners see pending and accepted invites with who accepted                                            |

---

## 12. Post-MVP Roadmap

1. Real-time co-editing in the wiki (Yjs)
2. Workspace-level "require 2FA" and passkeys
3. Custom workflows and board columns
4. Reports: velocity, cumulative flow, burndown improvements
5. Roadmap / timeline view for epics
6. Webhooks, REST API tokens, Git integration
7. SSO (OIDC/SAML), audit log export
8. Mobile-friendly PWA and push notifications
9. Instance admin UI (create workspaces, deactivate users) and a "members can invite" setting
10. Deeper AI: assignee suggestions from history, AI standup digest emails, confirm-before-apply AI actions (bulk edits), an MCP server so external assistants can read and file issues

---

## 13. Building With an AI Model

This project is built with an AI coding model (for example Claude Code), with you directing and reviewing. The plan, `CLAUDE.md` and project skills are what keep the model consistent from phase to phase.

### 13.1 Repo Files for the Model

| File                             | Purpose                                                                                       |
| -------------------------------- | --------------------------------------------------------------------------------------------- |
| `project-plan.md`                | The source of truth (this document). Keep it in the repo and update it when decisions change. |
| `CLAUDE.md`                      | Always loaded. Short: stack, commands, golden rules, where to look.                           |
| `.claude/skills/<name>/SKILL.md` | Loaded when relevant. Detailed rules and examples for one topic.                              |

**`CLAUDE.md` outline (keep under about 100 lines)**

```
# Project: lightweight Jira + wiki
Stack: Next.js (App Router), TypeScript, Postgres + pgvector, Drizzle, Tailwind, shadcn/ui, Biome, Vitest, Playwright
Plan: read project-plan.md; the current phase is stated in docs/phase.md (update it when a phase starts and ends)

## Commands
biome ci . | tsc --noEmit | vitest run | playwright test | drizzle-kit generate | docker compose up -d

## Golden rules
- Invitation only: no public signup route exists. Name is required at registration.
- Every query is scoped by workspace; use can() for authorization; never trust client ids
- Validate all input with Zod at the boundary
- Light theme only, no dark: classes; use design tokens, not raw colors
- No localStorage for app data; secrets only from env
- Rich-text, uploads and AI outputs are untrusted: sanitize, validate type and size
- Migrations are reviewed by a human before they are applied
- Finish a task only when biome ci, tsc and tests pass

## Where to look
Schema: project-plan.md section 5 | Auth flows: section 4 | Design tokens: section 7 | Phase tasks: section 6
Project skills are in .claude/skills (project-conventions, db-schema-drizzle, auth-and-sessions, ...)
```

### 13.2 Project Skills

| Skill                 | What it encodes                                                                                                           | Written in | Used in phases |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------- | -------------- |
| `project-conventions` | Folder layout, Biome rules, naming, Zod at boundaries, server actions vs route handlers, no `dark:` classes, commit style | 0          | all            |
| `testing`             | Vitest and Playwright patterns, data factories, what to test per phase, how to run tests against a throwaway database     | 0          | all            |
| `deploy-selfhost`     | Compose files, Caddy, backups and restore, migration and rollback steps                                                   | 0          | 0, 11          |
| `auth-and-sessions`   | Invite-only registration, email codes, TOTP, session cookies, hashing rules, no account enumeration, rate limits          | 1          | 1, 11          |
| `db-schema-drizzle`   | The section 5 schema, how to add a migration, what lives in SQL triggers vs app code, soft-delete and rank patterns       | 1          | 1-10           |
| `permissions`         | The single `can()` helper, workspace scoping on every query, the authorization test pattern                               | 2          | 2-11           |
| `shadcn-ui-density`   | Token mapping, compact sizes, customizing shadcn components, Lozenge, Priority icon, Issue key chip                       | 2          | 2, 3, 9        |
| `editor-tiptap`       | Shared TipTap config: mentions, issue chips, uploads, inline comment anchors, JSON plus text twin                         | 3          | 3, 4, 7        |
| `sprints-and-ranking` | Sprint state machine, completion transaction, `sprint_issue_history`, fractional ranking                                  | 8          | 8, 9           |
| `ai-features`         | `lib/ai` layer, suggest-only rule, budget checks, injection-safe prompts, evaluation fixtures                             | 10         | 10             |

**Existing skills to use:** `frontend-design` for every screen (so the UI stays dense and intentional rather than generic), and `skill-creator` to write and test the project skills above.

**How to write a good project skill**

- One topic per skill; a short description that says when to use it
- Concrete rules, a short correct example, and a "do not" list taken from mistakes the model actually made
- Link to the plan section instead of copying large parts of it
- After writing, test it: ask the model to implement a small piece using only the skill, and check the result
- Update the skill every time the same mistake appears twice

### 13.3 Per-Phase Working Loop

1. **Start:** update `docs/phase.md` with the phase, its tasks and its "done when" criteria. Open a new branch (`phase-3-issues`).
2. **Write or refresh the skills** named on the phase's "Skills" line.
3. **Plan first:** have the model propose the file-level plan and the schema or API changes; approve it before any code.
4. **Build in small tasks:** one task per commit (for example "create-issue server action + tests").
5. **Verify every task:** `biome ci`, `tsc --noEmit`, unit tests, and the relevant Playwright flow must pass.
6. **Self-review pass:** ask the model to review its own diff against the skills and the golden rules (missing workspace scope, missing `can()`, unvalidated input).
7. **Human review** of the high-risk list below.
8. **Close the phase:** check the "done when" list, merge, update the plan and skills with anything learned.

### 13.4 Always Review By Hand

- Auth: login codes, TOTP, recovery codes, sessions, invites, bootstrap CLI
- Every authorization check and every query that touches more than one workspace
- Database migrations and SQL triggers (before they are applied)
- File uploads and downloads (signed URLs, type and size checks)
- Sprint completion and rank rebalancing transactions
- Wiki publish and conflict handling
- AI prompts, retrieval filters and budget enforcement
- Dockerfiles, Compose, Caddy, backup scripts

### 13.5 Tools to Give the Model

| Tool                                            | Use                                                                                |
| ----------------------------------------------- | ---------------------------------------------------------------------------------- |
| Shell access to the repo                        | Run lint, types, tests, migrations (against the dev database only)                 |
| Postgres MCP, read-only, dev database           | Inspect the real schema and query results instead of guessing                      |
| Playwright (MCP or test runner)                 | Drive the UI, check the board and flows, capture failures                          |
| Documentation lookup MCP (for example Context7) | Current Next.js, Drizzle, shadcn and TipTap APIs, because training data goes stale |
| shadcn MCP / CLI                                | Add and inspect components from the registry                                       |

### 13.6 Guardrails

- The model works on the dev database and dev credentials only; production credentials never enter its context
- No secrets in prompts, skills or `CLAUDE.md`
- Destructive commands (drop, truncate, force push, `docker volume rm`) need your explicit approval
- Pin dependency versions; the model must not add packages without saying why
- Keep commits small and branches per phase so any bad change is easy to revert
- Never merge with failing checks
- Third-party AI tools (MCP servers, hooks, skills, plugins) run with your permissions: read the install steps, pin versions, prefer project-scoped installs, and review changes to `.claude/` like code

### 13.7 Definition of Done (per task)

- Behaviour matches the phase's tasks and the schema in section 5
- Input validated, authorization checked, workspace scope applied
- Tests added or updated; `biome ci`, `tsc --noEmit` and tests pass
- No new `any`, no `dark:` classes, no raw colors, no console logging of secrets
- Plan, skills or `CLAUDE.md` updated if a decision changed

### 13.8 Context and Code-Intelligence Tools

As the repository grows, an AI model tends to forget the structure, re-read the same files (wasting tokens), and rely on outdated library knowledge. These tools target those problems. They were researched in December 2026: confirm each tool's official repository and current install steps before installing, because projects in this area change quickly.

| Tool         | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Best for                                                                                                                                  | Adopt when                                      | Notes and cautions                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Graphify** | Turns a project (code, SQL schemas, docs, PDFs, images) into a persistent, queryable knowledge graph. The agent asks "what connects X to Y", "trace the path between A and B", "explain Z" instead of grepping. Code is parsed locally with tree-sitter (about 40 languages) with no LLM or embeddings; docs, PDFs and images get a semantic pass using your model. Produces `graph.html`, `GRAPH_REPORT.md` and `graph.json` in `graphify-out/`. Relationships are labelled EXTRACTED, INFERRED or AMBIGUOUS. Installs a skill and hook for Claude Code (`graphify install --project`), updates incrementally, and can expose MCP. | Understanding how auth, permissions, schema and routes connect; fast orientation for a fresh session; seeing which areas a change touches | After Phase 2-3, when there is real code to map | The official PyPI package is `graphifyy` (double y); other `graphify*` packages are not affiliated, and several GitHub repos share the name, so confirm the official one first. Start with the default install (it nudges the agent to query the graph); the optional strict mode blocks the first raw file read and is worth trying only after that. Add `graphify-out/` to `.gitignore` at first; decide later whether to commit `GRAPH_REPORT.md`. |
| **Serena**   | Open-source toolkit (MCP server) that gives the agent IDE-like tools built on language servers: find symbols and references, and make symbol-level edits instead of reading whole files and doing string replacements. Supports TypeScript and JavaScript among 30+ languages.                                                                                                                                                                                                                                                                                                                                                      | Refactors, rename and find-usages across files, targeted edits in a larger codebase, saving tokens                                        | After Phase 3, once the codebase has some size  | Its own documentation says it adds little for very small tasks or when writing code from scratch. Needs `uv` and the TypeScript language server; it starts a small local dashboard.                                                                                                                                                                                                                                                                   |
| **Context7** | MCP server (also a CLI and a skill) that pulls version-specific library documentation and examples into the prompt, so the model stops using outdated or invented APIs. Exposes two tools: resolve a library name to an id, then query its docs.                                                                                                                                                                                                                                                                                                                                                                                    | Next.js, Drizzle, shadcn/ui, TipTap, Zod, otplib, pg-boss, Playwright: libraries whose APIs change                                        | From day 1 (Phase 0)                            | Add a rule to `CLAUDE.md` so it is used automatically. A free API key gives higher rate limits. Library documentation is community contributed, so verify important details. Your library questions are sent to Context7's service, so keep secrets out of them. Also listed in the Claude Code plugin directory.                                                                                                                                     |
| **Repomix**  | Packs a whole repository into one AI-friendly file (XML or Markdown) with token counts, optional `--compress`, and `.gitignore` awareness.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | One-off snapshots: giving a whole-repo view to a chat model for an architecture or security review, or a briefing for a new tool          | Occasionally (for example before Phase 11)      | Not needed day to day when the agent can read files. Exclude `.env`, secrets and `graphify-out/`, and check the output for secrets before sharing it anywhere.                                                                                                                                                                                                                                                                                        |

**Built into Claude Code (no third-party install)**

- **Hooks** in `.claude/settings.json`: run `biome check --write` after every edit, and block destructive commands (`rm -rf`, `docker compose down -v`, `DROP`, `TRUNCATE`, force push) so the guardrails in 13.6 are enforced, not just requested. Check the Claude Code documentation for the exact configuration format.
- **Subagents** in `.claude/agents/`: a `reviewer` that checks a diff against the project skills and golden rules with a fresh context, and optionally a `test-writer`. A separate reviewer catches things the author-model overlooks.
- **Plan mode and small sessions:** plan large changes before editing; start a fresh session per task and hand over through `docs/phase.md` so context stays small.
- **Plugin directory:** it lists code-review (multiple review agents with confidence scoring), code-simplifier and GitHub integrations. Evaluate when you need them rather than installing up front.

**How the tools fit together**

- Graphify answers "how is this system connected?" (structure and relationships across files, docs and the schema).
- Serena answers "find and change this symbol precisely" (navigation and edits).
- Context7 answers "how does this library work in the version I use?" (external documentation).
- Repomix answers "give me the whole repo as one file" (one-off sharing).
  They overlap little, but every MCP server and hook adds tool descriptions and instructions to the model's context, so add them gradually.

### 13.9 Recommended Adoption Order

| When                               | Add                                                                                     | How to judge it                                                                                                                                                                                                                                 |
| ---------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 0                            | Context7 plus the `CLAUDE.md` rule; Biome-on-edit hook; destructive-command guard       | Fewer wrong or outdated API calls; formatting never needs a fix-up commit                                                                                                                                                                       |
| Phase 2-3 (about 30+ source files) | Graphify in default mode; Serena with the TypeScript language server                    | Run the same 3 tasks (for example "add a field to issues end to end", "rename a helper used in many files", "explain how an invite is accepted") with and without each tool; keep it only if it cuts tokens or time, or avoids wrong-file edits |
| Phase 3 onward                     | `reviewer` subagent run before each commit                                              | It finds real problems (missing workspace scope, missing `can()`, missing tests) more often than it produces noise                                                                                                                              |
| Before Phase 11                    | Repomix snapshot (secrets excluded) for an independent architecture and security review | Review findings are tracked in `docs/phase.md`                                                                                                                                                                                                       |

Keep this list short: a tool that is not clearly helping after a week is removed.
