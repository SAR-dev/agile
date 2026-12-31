# Features

A complete map of what Agile provides today, checked against the code. For step-by-step usage, see the [User guide](user-guide.md); for plain-language terms, the [Glossary](glossary.md); for edge-case behavior, the [Behavior reference](behavior-reference.md); and for the illustrated technical design, the [Architecture guide](architecture/README.md).

## Navigation, home and search

- **Persistent app shell:** collapsible rail, contextual sidebar, top bar with breadcrumbs, language/theme switchers and notification bell, plus mobile navigation. A workspace picker switches between workspaces and remembers the last visited workspace and project.
- **Workspace home views:** Assigned to me, Watching, Mentions and replies, Active sprints, Recent, Starred, Activity and Saved views, with count badges and unread mention indicators.
- **Workspace Dashboard:** my open tickets, sprint progress, recent activity and saved views.
- **Project Overview:** active sprint and days remaining, "Needs attention" (triage, blocked, unassigned), my work, next release, upcoming meetings, linked docs and recent activity. Users can choose Overview or Board as their default project landing page.
- **Global search** (`/w/[ws]/search`): `tsvector` full-text matching with trigram `ILIKE` fallback (including Japanese), tabs for All / Tickets / Pages / Meetings, ticket-key lookup such as `ENG-42`, a JQL-like filter syntax (`key:`, `assignee:me`, `status:`, `category:`, `label:`, `sprint:active`, `type:`, `due:overdue`, `field_<key>:value`, quoted phrases), sorting by relevance/updated/created/due/priority and highlighted snippets. All results respect project and wiki ACLs.
- **Command palette and keyboard shortcuts:** `⌘K` / `Ctrl+K` searches tickets, pages and actions; `/`, `C`, `E`, `M`, `?` and `G` chords navigate quickly; triage queue supports keyboard keys; ticket cards can be dragged with the keyboard.
- **Stars:** star projects, wiki spaces and wiki pages; starred items appear in the rail, on Home and on the wiki home.

## Workspaces, projects and access

- **Workspaces** contain projects, wiki spaces, members, statuses, ticket types, transition rules, project/workspace templates, API tokens, webhooks, automations, AI settings and settings. Workspace roles are **owner** and **member**.
- **Projects** have a short key (for example `ENG`), a primary lead, an icon, custom fields, labels, components with leads, releases with lifecycle (`planned → active → released | archived`), ticket templates, project templates, baselines, sprint cycle settings, triage settings, per-project reaction emojis and an optional AI assistant name.
- **Project access:** open to all workspace members by default, or restricted with the `projects.restricted` switch and per-project roles (`lead`, `member`, `viewer`). Listed roles are honored on open projects too; adding or removing `project_members` rows alone never restricts a project. Restricted projects require at least one listed lead (workspace owners are implicit leads), and unlisted users get **404**, not 403. Access requests let members ask to join restricted projects; approval always adds them as `member`.
- **Role presets and member management:** one-click Open / Core team / Stakeholders presets, bulk add by email, copy team from another project, and an append-only record of project role changes.
- **Invitation-only workspace membership:** no public sign-up or self-service workspace creation. Workspace owners email invites (7-day expiry, 20 per workspace per UTC day) with resend and revoke; removing a member revokes their grants, sessions and API tokens and deletes their saved AI chats. Accounts can also be created by operator bootstrap or a first OIDC sign-in, but neither grants workspace access without an invite or setup link.
- **Statuses and types administration:** custom statuses with categories (`todo`, `doing`, `done`), colors and ordering; custom ticket types with parent rules (`none`, `epic_child`, `subtask`, `any`); per-type status transition matrices with seven possible required fields (`title`, `description`, `assigneeId`, `startDate`, `dueDate`, `estimate`, `labels`) and archived status/type restoration.
- **Icons and avatars:** 24 built-in glyph presets or validated PNG/JPG/WebP uploads for project and workspace icons, served through authenticated workspace-scoped routes with `ETag`.
- **Archiving:** archived workspaces disappear from the tenant plane for everyone including owners (restore is a system-admin action); archived projects are hidden and read-only except restoration by a lead or owner.
- **Storage quota:** a 5 GB default per workspace, overridable per workspace by system admins, enforced on attachment and chat-file uploads.
- **Access control decision tree:** [`docs/permission-tree.md`](permission-tree.md), backed by the single `can()` / `assertCan()` helper.

## Tickets and collaboration

- **Ticket types:** default `epic`, `story`, `task`, `bug` and `subtask`, plus workspace-defined custom types. Statuses are workspace-managed with `todo`, `doing` and `done` categories; the category — not the status name — drives completion, blockers, resolution timestamps, burndown and reports.
- **Ticket fields:** summary, description, type, status, priority (`highest` to `lowest`), assignee, reporter, watchers, parent, sprint, labels, estimate, start/due dates, component, release, rank, resolution timestamp and per-project custom fields of six kinds (`text`, `number`, `select`, `user`, `date`, `checkbox`). Custom fields support required flags, select options, reordering and archive/restore.
- **Shared TipTap editor with capability presets:**
  - *Descriptions and wiki pages (full preset):* headings, formatting, alignment, highlight colors, tables with cell merging, task lists, panels, collapsible sections, links, emoji, slash and bubble menus, safe Markdown paste, `@` member mentions, `#KEY` ticket chips, image/video/audio blocks, in-browser audio and screen recording, image annotation (arrow, box, text, blur, crop), Excalidraw-style sketches, link embeds, TOC / child-pages macros, Mermaid and PlantUML diagrams rendered from `codeBlock` languages, and self-hosted draw.io embedding when `DIAGRAMS_URL` is configured.
  - *Comments (light preset):* text formatting, inline images, ticket chips, plain-text `@` mentions and code blocks; no diagram, sketch, table or heavy media blocks.
- **Collaboration:** threaded comments with emoji reactions (limited to the project's configured palette), mentions, close/reopen threads, one pinned summary root per ticket, separate paged closed-thread list, deep links to comments, one-level replies, ranked checklists and worklogs (time tracking with minutes or `3h 30m` input, comments and spent totals).
- **Attachments:** on tickets, comments, wiki pages and meetings; permission-checked, stored in private S3-compatible object storage (see [Attachments and media](#attachments-and-media)).
- **Links:** ticket relations (`blocks`, `relates`, `duplicates` and inverse labels) with cycle prevention on `blocks`, plus development links to branches, pull/merge requests, commits and deployments with CI check results attached.
- **Workflow rules:** per-type status transition checks, seven possible required fields, enforced blocking when entering a `done` category (overridable only by a project lead/owner with an activity event) and confirmation on stale edits via `expectedUpdatedAt`.
- **Ticket templates:** per-project, per-type templates prefilling title, description, checklist, subtasks and custom field values, with a default template per (project, type).
- **Saved filters and views:** private or workspace-shared ticket filters, plus saved board/backlog views with URL-encoded filter chips, grouping, sorting, visible columns and display options.
- **List and table tools:** ~25 filter chips (assignee, label, type, epic, mine, blocked, sprint, status category, overdue, dates, release, component, priority, parent, custom field), sortable columns, row selection and CSV export (with formula neutralization, BOM and truncation notice).
- **Bulk and lifecycle actions:** bulk edit (status, assignee, priority, release, component, labels, due date, custom fields, sprint) with per-item results and retry, clone ticket, move ticket to another project (new key, label/custom-field remapping by name, subtree renumbering), reschedule from the roadmap with transitive blocked-successor shifting, git branch name command, and soft delete / restore with hierarchy rules.
- **Activity feed and watchers:** typed ticket events (field, status, assignee, sprint, parent, label, link, comment, attachment, worklog, checklist, dev-link, pin, resolve), grouped by day with filters and pagination. Watch subscriptions track reporter, assignee, mentioned, commenter and manual reasons.
- **Triage queue:** API-created tickets on a triage-enabled project enter a FIFO queue with rotating active triage assignees, snooze, optional required non-default priority, and accept / decline / merge-as-duplicate actions with keyboard shortcuts.
- **Baselines and manual automation buttons:** snapshot filtered tickets and diff exact scope changes (entered, left, changed, deleted); manual automation rules appear as one-click custom action buttons on the ticket header.

## Boards, backlog and sprints

- **Board:** drag-and-drop status changes and rank ordering, grouping by status/assignee/epic, filters, quick create in a column, swimlanes and a staged pending-moves bar with undo, discard, conflict detection and leave guard before committing each change.
- **Backlog:** fractional ranking (`rank text COLLATE "C"` via `rankBetween`) so a drag updates one row; drag between unscheduled work and sprint sections, bulk "move selected" and start-sprint actions, also staged until Submit.
- **Sprints:** create, edit, delete (planned and empty only), start (one active sprint per project), complete and roll over unfinished work to the backlog, an existing sprint or a new sprint. `sprint_ticket_history` records every stint with `addedAt`, `removedAt`, estimates at add/end and outcome (`completed`, `incomplete_to_backlog`, `incomplete_to_sprint`, `removed`).
- **Automatic sprint cycles:** optional per-project cycle length (1–12 weeks) with a daily job that keeps the next planned sprint ahead and auto-completes an ended active sprint, rolling unfinished work forward; starting a sprint remains manual.
- **Sprint reports:** committed points, completed / not completed / carried-over counts, weekday burndown (ideal and actual lines from history and status events), completed and remaining ticket lists, scope-change list, partial-history indicator, shareable link and CSV export of scoped tickets with outcomes. The sprints index also shows velocity, recent velocity average, a capacity meter and a 30-day cumulative flow chart.

## Delivery views, reports and meetings

- **Epics view:** create epics and track children's done progress.
- **Roadmap:** interactive Gantt timeline with week/month/quarter zoom, sprints lane, child-ticket toggle, drag bars to reschedule with dependent-shift preview, edge resize for dates and drag handles to draw `blocks` dependencies, plus warnings outside epic dates.
- **Calendar:** start/due bars with day/week/month/quarter zoom, status/assignee/type/sprint filters and an overdue count.
- **Releases:** lifecycle (`planned → active → released | archived`), progress and linked tickets.
- **Project Docs:** linked wiki spaces in the project sidebar and recent pages on Project Overview.
- **Baselines:** store scope snapshots from saved filters and diff exact changes since the snapshot.
- **Analytics reports** (`/w/[ws]/reports` and `/w/[ws]/p/[key]/reports`) grouped as **Flow** (Aging WIP, Cycle and lead time with median/P85, Time in status with longest waits, Created vs resolved, Throughput), **Team** (Workload) and **Plan** (Sprint commitment, Estimate accuracy), with shared date/project/type/assignee filters and per-view CSV export.
- **Meetings:** list and month/week calendar views, kinds (standup, planning, retro, review, other), video links (Zoom, Google Meet, Teams, other) with Join buttons and copy-invite details, attendees, agenda wiki page (auto-created and recreatable), outcomes, ranked action items with one-click conversion to tickets, reminders, meeting attachments, archive/restore and `.ics` calendar inclusion.

## Wiki and the shared editor

- **Spaces:** access levels `none | view | edit | admin` from space defaults plus explicit member grants, an optional link to a project, emoji icon, starring, watching and archive/restore. Workspace owners are space admins.
- **Hierarchical pages:** nested parent tree with fractional ranks, slim lazy tree above 300 pages, drafts per user with a base version, three-way block-level merge on publish (unrelated edits combine; conflicting blocks become conflict panels for manual resolution, with `force` as an escape hatch), immutable numbered version history with inline/side-by-side diff, version links, rollback and restore as a new version.
- **Templates:** six immutable global built-ins (Meeting notes, Sprint retro, Spec, Decision record, How-to guide, Release notes) plus custom templates shared across the **workspace** (managed by workspace owners, savable from the page editor); templates are not per-space.
- **Page content features:** page links stored by target id (so renames and moves never break them), ACL-checked backlinks, `#KEY` ticket references, space labels with a label management page, page and space watchers, reactions, attachments, inline anchored comments on selected text, closed/pinned comment threads, Markdown download, duplicate page and copy link.
- **Page-level permissions:** `inheritSpaceAccess = false` plus per-user grants managed by space admins; workspace owners reach every page.
- **Verification and review:** page owner assignment, verification with due dates (default +90 days), admin review queue, stale-page radar, manual "Remind owner" nudges and weekly stale scans.
- **Reading tools:** print view (light theme, waits for diagrams, does not count as a read), daily aggregated view counters (no per-user tracking) and admin wiki activity analytics (top pages/spaces and never-viewed published pages).
- **Shared editor:** the same TipTap extension set and `.wiki-prose` styles power wiki pages, ticket descriptions, comments and private notes, with capability presets and host capabilities so unavailable controls are hidden rather than dead.

## Attachments and media

- **Two-phase presigned upload:** request a signed PUT from the server, upload bytes directly to RustFS, then confirm. Permission and quota checks run before presigning and again at confirmation.
- **Validation and hardening:** 25 MB default per file, 5 GB per-workspace quota (admin override), blocked extensions and magic-byte sniffing, ClamAV virus scanning (fail-closed by default), embed-reference check before deletion, and cleanup of stale pending/orphaned objects.
- **Image and video processing:** per-context image policies (`ticket`, `comment`, `wiki`, `project_icon`, `feedback`) with presets, EXIF/GPS stripping, PNG mode, thumbnails and a sample-image test panel in `/admin`; background video compression via ffmpeg with configurable dimensions, quality, bitrate and `keepIfSmaller` (requires the `boss` worker).
- **Permission-checked downloads:** description images reference `/api/attachments/<id>/download` (never a long-lived signed URL), which checks the parent ACL and redirects to a short-lived signed URL; `?thumb=1` and `?download=1` variants are supported.
- **Storage browser:** workspace settings show used/quota, largest files, search by file/ticket/person and attachment deletion.

## Personal productivity

- **To-do list:** private per user and workspace, with rich-text bodies and links back to source tickets, pages, comments or page comments; one open item per source, open/done sections with cursor paging, and access-filtered source links.
- **Day plan:** private ranked daily items from tickets, pages, comments, page comments and meetings, with notes, manual timers (one running session per item, 12-hour cap), session edit/delete, carryover, "hide from others", a visibility consent notice and daily/range CSV reports split by the user's timezone.
- **Team view (`/w/[ws]/team-now`):** a 24-hour timeline per teammate built from work sessions and timed meetings, showing **when** people are busy; hidden items and meetings are excluded for everyone including their owner, and titles/links are filtered by the viewer's access.
- **Private notes (`/notes`):** one global notebook per user outside every workspace, with a wiki-style formatting editor (no uploads, embeds or sharing), title, plain-text excerpt, modified date in a drag-sorted list, search, local drafts and optimistic-concurrency conflict handling.

## Notifications

- **In-app inbox:** 17 event types, priority-ordered All / Unread / Mentions / Snoozed / Archived views with badges, mark read / mark all read, snooze presets (later today, tomorrow, next week, custom ≤ 30 days), archive and unarchive. The bell updates live over SSE with a 60-second polling fallback; SSE carries ids only, never content.
- **Email and digests:** per-type in-app and email preference matrix, immediate best-effort email or a daily digest at 08:00 in the user's timezone, heavy-watcher batching (≥ 10 watched tickets), email catch-up retries and claim-before-send deduplication. Automation notifications are in-app only.
- **Due-date and review alerts:** daily due-soon notifications to assignees (deduped per user/ticket/due date), stale-page owner nudges and meeting invitations/reschedules/reminders.
- **Personal `.ics` calendar feed:** token-authenticated, rotatable, 90-day-expiring URL listing open tickets assigned to or reported by you with due dates (−7…+30 days), start/end dates of planned and active sprints (−7…+60 days), and meetings you attend (−7…+30 days), all filtered by your access.

## Integrations, API and automations

- **REST API v1:** workspace-scoped `agt_` bearer tokens (256-bit random, SHA-256 hashed, shown once, 90-day expiry, `read`/`write` scopes, 300 req/min, creator's current membership and project roles re-checked on every call), session-only token management, and OpenAPI 3.1 at `/api/v1/openapi.json`. Covers projects, tickets and status transitions, sprints start/complete, search, wiki read and token admin.
- **Outbound webhooks:** HMAC-SHA256 signed deliveries (`x-agile-signature`), encrypted rotatable secrets, test ping, up to 5 attempts with backoff, delivery ledger with manual retry, and SSRF-guarded DNS-pinned POSTs that never follow redirects. Chat notifications to Slack, Discord and Teams-compatible destinations are webhook subscriptions with host-specific message formatting.
- **Inbound webhooks:** GitHub, Gitea and Forgejo (HMAC-SHA256), GitLab (`x-gitlab-token`) and a generic endpoint (HMAC-SHA256 or shared token); workspace proven by exactly one matching secret, 1 MB body cap, IP rate limits, delivery-id deduplication, last-20 delivery outcomes and automatic release of receipts on failure so provider retries are processed.
- **Development links and CI results:** branches, PRs/MRs, commits and deployments linked from normalized Git/CI events; GitHub `check_run` / commit `status` and GitLab `pipeline` results matched by commit SHA or head SHA, with stale-head filtering and a `failed > passed > pending` summary. Manual unlinking sets `removed_at` so later events neither restore nor trigger automations.
- **Automations:** 15 triggers, condition builder (`eq`, `neq`, `contains`, `before`, `after`, `any` OR groups), 16 action types, `if` branching and `for_each` over subtasks/parent/linked tickets, placeholders, dry-run, run history, actor-based execution with auto-disable when the actor leaves/loses access, recursion guard and 12 starter recipes. Scheduled rules cover due dates, daily/weekly/monthly cadences and **recurring tickets from templates**; manual rules appear as custom action buttons on tickets.
- **Jira / Confluence importer:** CLI import from Jira CSV or Jira REST and Confluence HTML export or Confluence REST, with `--dry-run`, field mapping, user resolution, ADF/HTML/wiki-markup conversion, `--update`, `--verify`, `--create-users` and JSON reports.

## AI assistance (bring your own server)

Each workspace connects one OpenAI-compatible provider with an AES-256-GCM encrypted API key (write-only in the UI; optional for keyless local servers); no provider key ships with the app. Provider URLs are SSRF-guarded.

- **AI drafting:** ticket description drafting and wiki page summaries, previewed in a dialog for manual insert/replace — never saved automatically.
- **Workspace AI chat** (`/w/[ws]/chat`): project picker including "No project", streamed replies, suggested prompts, copy and Markdown export, **private per-user folders spanning that user's projects**, and a private history labelled by project, ticket or page (50 unpinned chats per project, up to 10 pinned, 90-day retention). Project leads can set a per-project assistant name.
- **Context-aware chat:** open from a ticket page or side panel (ticket, comments, parent, children, linked tickets and readable mentioning wiki pages) or a published wiki page (page, open comments, child/linked pages and mentioned tickets), filtered by the reader's access and fitted into a 16,000-character budget.
- **App help:** ask how to do something or why an action was refused; keyword-ranked sections of the viewer's language user guide and the behavior reference are attached with exact guide links and the asker's role in the system prompt.
- **`@` references:** attach up to five readable tickets from the selected project or published readable wiki pages, re-checked on every question.
- **Chat files:** text always allowed; PDFs and images only when a workspace owner enables each switch. Presigned upload, virus scanning, extraction/encoding and per-question/per-chat caps apply; uploaded files and chats are private to their author.

## Identity, accounts and security

- **No public sign-up:** workspace membership requires an email invite (or operator bootstrap). Accounts are created by accepting an invite, workspace setup, admin/CLI bootstrap or a first OIDC sign-in, which provisions a **membership-less** user.
- **Passwordless sign-in:** six-digit email code or single-use magic link sent in one email, HMAC-bound to the address, 10-minute expiry, 60-second resend cooldown and constant-time comparison.
- **Optional OIDC SSO:** one instance-wide provider enabled by `OIDC_*` env variables, with discovery, state/nonce, RS256/ES256 JWKS ID-token verification, verified email requirement, optional account linking/unlinking from Account → Security and TOTP still enforced after SSO.
- **Optional TOTP 2FA:** 30-second step, ±1 window, AES-256-GCM encrypted secret, replay protection, 10 one-time recovery codes, `mfa_pending` session gate and session cookie rotation on MFA completion; system-admin 2FA is optional and can be pre-enrolled with `cli.js setup-admin-2fa`.
- **Sessions and rate limits:** `__Host-session` (`HttpOnly; Secure; SameSite=Lax`, 30-day TTL), active session list, revoke one or sign out all other devices; atomic fixed-window Postgres `rate_limits` for login, verification, 2FA, invites, sessions, OIDC and API tokens; origin guard on state-changing auth routes.
- **Account settings:** profile details (bio, team, location, skills, web links), crop/zoom avatar upload and removal, light/dark/system theme, English/Japanese language, project landing preference, per-type notification matrix, digest toggle and `.ics` feed token rotation.
- **Deactivation:** system admins deactivate rather than delete users; deactivation revokes all sessions and API tokens immediately and empties every authorization context. Self-deactivation and deactivating the last active system admin are refused.

## Feedback board

- **Instance-wide `/feedback` board** outside every workspace: signed-in users read, post bug/feature ideas, upvote, reply and attach photos (JPEG/PNG/WebP/GIF); authors can delete their own posts/replies, and system admins can delete any content or set post status (`open`, `planned`, `done`, `declined`) with an audit log. Sort by votes or newest, filter by Bugs/Features.

## System administration and operator CLI

- **`/admin` plane:** overview with attention items (DB down, storage unreachable, failed jobs, stale API tokens, dormant users), users, workspaces, activity aggregates (active users, sign-ins, wiki popularity, storage by workspace, largest files), health (DB latency, RustFS, pg-boss job counts, record counts), filterable audit log and instance-wide announcements (`info`, `warning`, `maintenance`, up to 10 active banners).
- **User controls:** deactivate/reactivate, revoke sessions, reset 2FA (also revokes sessions and API tokens), set job title.
- **Workspace controls:** create workspace with a one-time setup invite emailed only, resend setup, appoint owner, set/clear attachment quota, archive and restore.
- **Instance settings:** per-context image policies, video processing policies, ClamAV virus scanning (`enabled`, `failClosed`, `timeoutMs`) and per-project reaction emoji palette (1–12 from 24).
- **CLI:** `create-workspace`, `test-email`, `promote-admin`, `demote-admin`, `setup-admin-2fa`, `admin-memberships`, `set-owner`, `remove-admin-memberships` and `import`. System admins hold no workspace memberships and get 404 in the tenant plane.

## Platform, localization and public surfaces

- **English and Japanese UI** via `next-intl`, resolved from user setting → `NEXT_LOCALE` cookie → `Accept-Language` → English; URLs have no locale prefix and user-authored content is never translated.
- **Installable PWA** with online-only workspace data: installability/offline-shell service worker only; navigations, RSC, Server Actions and API requests are never cached offline.
- **Warm Paper design system:** light/dark/system tokens, 32 px controls, 8 px radius, IBM Plex Sans/Mono with a CJK system stack; new components start on the interactive `/showcase`.
- **Public surfaces:** landing page, `/docs` documentation site with automatic Japanese version selection and staleness/English-only notices, `/showcase`, runtime branding (app name, tagline, logo, primary color), dynamic OpenGraph/Twitter images, and status pages for maintenance, no-access and 500 errors.
- **Deployment:** self-hosted Docker Compose (three stacks; HTTPS proxy supplied by the operator) and a documented serverless Vercel option using cron sweeps (`JOB_DISPATCH=sweep`; video compression requires the `boss` worker).
- **Read-only mock fixture API** at `/api/mock/[...path]` plus a deterministic mock AI provider for demos, screenshots and tests.

## Background jobs

The standalone pg-boss worker (`worker.js`) runs 11 queues — `email.send`, `email.catchup`, `notification.digest`, `cleanup.expired`, `cleanup.attachments`, `video.process`, `webhook.deliver`, `meeting.reminders`, `sprint.cycles`, `automation.due_scan` and `automation.schedule` — with UTC cron schedules, a heartbeat and retention cleanup. Serverless deployments trigger the equivalent `/api/jobs/*` sweep endpoints with `JOB_SECRET` / `CRON_SECRET`.

## Non-goals

Public sign-up, offline editing of workspace data, real-time co-editing, native mobile apps, per-workspace branding, a built-in AI provider, plugin marketplace and per-user behavior tracking are deliberately out of scope.
