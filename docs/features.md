# Features

A concise, code-verified map of what Agile provides today. For step-by-step usage, see the [User guide](user-guide.md); for plain-language terms, the [Glossary](glossary.md); for edge-case behavior, the [Behavior reference](behavior-reference.md); and for illustrated technical design, the [Architecture guide](architecture/README.md).

## 1. Access & navigation

- **Invitation-only membership:** no public sign-up or self-service workspace creation; passwordless sign-in by 6-digit email code or single-use magic link, optional OIDC SSO and TOTP 2FA with recovery codes, session view/revocation and Postgres-backed rate limits.
- **Persistent app shell:** collapsible rail, contextual sidebars, top bar with breadcrumbs, language/theme switchers and notification bell, ; desktop only — mobile will be a separate application; remembers the last workspace and project.
- **Home views, Dashboard and Project Overview:** assigned to me, watching, mentions, active sprints, recent/starred/activity/saved views; sprint progress, "needs attention", my work, next release, upcoming meetings and linked docs.
- **Search and shortcuts:** full-text and Japanese trigram search with ticket-key lookup and `key:`/`status:`/`assignee:`/`label:`-style filters; `⌘K` command palette, `/`, `C`, `E`, `M`, `?` and `G` chords, keyboard card dragging and starring of projects, spaces and pages.

## 2. Workspaces & tickets

- **Workspaces and projects:** roles `owner`/`member`, projects with short keys, primary leads, icons, components, releases, project/ticket templates and archive/restore. Project access is open by default or restricted via `projects.restricted` with `lead`/`member`/`viewer` grants, access requests, role presets and bulk member management; inaccessible resources return 404. See the [permission tree](permission-tree.md).
- **Workflow configuration:** workspace-managed statuses (`todo`/`doing`/`done`), custom ticket types with parent rules, workflows (transitions and conditions) chosen per project or ticket type, custom fields (text, number, select, user, date, checkbox), labels, per-project reaction emojis and a 5 GB default storage quota.
- **Tickets:** type, status, priority, assignee, reporter, watchers, parent, sprint, labels, estimate, dates, component, release, custom fields and fractional rank; optimistic-concurrency conflict protection.
- **Collaboration:** shared TipTap editor with a full preset for descriptions/wiki pages and a light preset for comments (mentions, `#KEY` chips, inline images, code blocks); threaded comments with reactions, close/reopen, one pinned summary, checklists and worklogs.
- **Ticket tools:** saved filters and views, ~25 filter chips, sortable table with CSV export, bulk edit, clone, cross-project move, reschedule, triage queue, ticket relations (`blocks`/`relates`/`duplicates`), development links to branches/PRs/MRs/commits/deployments with CI checks, activity feed, watchers, soft delete/restore, baselines and manual automation buttons.

## 3. Planning & delivery

- **Board and backlog:** drag-and-drop status changes, grouping by status/assignee/epic, swimlanes, inline creation and staged pending moves with conflict detection; fractional-ranked backlog and sprint planning.
- **Sprints:** create, start (one active per project), complete and roll unfinished work to backlog/another/new sprint, with `sprint_ticket_history`, outcome tracking and optional automatic sprint cycles.
- **Delivery views:** epics, interactive Gantt roadmap (drag to reschedule, resize dates, draw dependencies), calendar, releases with lifecycle, project docs, baselines with exact scope diff and sprint reports (burndown, scope changes, velocity, cumulative flow, capacity, CSV).
- **Analytics reports:** eight views grouped as Flow (Aging WIP, Cycle and lead time, Time in status, Created vs resolved, Throughput), Team (Workload) and Plan (Sprint commitment, Estimate accuracy), with shared filters and CSV export.
- **Meetings:** list and month/week calendar, kinds, Zoom/Meet/Teams links, agenda wiki page, attendees, outcomes, ranked action items with one-click ticket conversion, reminders and archive/restore.

## 4. Knowledge, files & personal

- **Wiki spaces:** `none`/`view`/`edit`/`admin` ACL, starring, watching, project link, archive/restore; nested pages with page-level permissions and a lazy tree above 300 pages.
- **Pages and publishing:** per-user drafts, three-way block-level merge on publish with conflict panels, immutable version history with inline/side-by-side diff and restore, six global built-in templates plus workspace-wide custom templates, links by target id, backlinks, ticket references, labels, anchored/closed/pinned comments, reactions, attachments, verification and stale-page review, print view, view counters and Markdown export.
- **Attachments and media:** two-phase presigned uploads to private S3-compatible storage with 25 MB file / 5 GB workspace limits, MIME sniffing, blocked extensions, ClamAV scanning, per-context image policies and thumbnails, background video compression, permission-checked downloads with an embed-reference guard, and a workspace storage browser.
- **Personal workspace:** day plan with timers, notes, optional planned times in half hours, plain-text items, team-visible blockers, carryover from the last planned day and hidden items, plus your own range history — no hour totals, durations, exact session times or CSV anywhere; team view that opens on a now/next/done list and a 24-hour timeline, never revealing hidden items, notes or unauthorized titles; one global private `/notes` notebook with drag ordering and no uploads or embeds.
- **Notifications:** 17 event types, per-type in-app/email preferences, live SSE bell with polling fallback, inbox with read/snooze/archive, immediate email or 08:00 local daily digest (with heavy-watcher batching), due-date and stale-page alerts, and a rotatable personal `.ics` feed for due tickets, sprint boundaries and attended meetings.

## 5. AI & integrations

- **Bring your own AI server:** one OpenAI-compatible provider per workspace with an encrypted, write-only API key (optional for keyless local servers); SSRF-guarded URL policy.
- **AI assistance:** ticket description drafting and wiki page summaries (previews inserted manually), workspace chat with project picker and private per-user folders, context-aware chat from tickets/wiki pages, `@` references (up to five readable tickets or pages), role-aware app help linked to the user guide, chat file uploads, private history with 90-day retention and per-project assistant naming.
- **REST API v1:** workspace-scoped `agt_` bearer tokens (90-day expiry, `read`/`write` scopes, 300 req/min), OpenAPI 3.1 at `/api/v1/openapi.json`, covering projects, tickets, status transitions, sprints, search, wiki read and token admin.
- **Webhooks and Git/CI:** signed outbound webhooks with retries, delivery logs, SSRF guard and Slack/Discord/Teams formatting; inbound GitHub/GitLab/generic receivers with HMAC or token verification, deduplication, development links, CI check results and deployments (GitHub/GitLab events or a signed `generic` payload). Board cards show PR/MR status.
- **Automations and importer:** 18 triggers, condition builder with `if`/`for_each`, 16 action types, 16 starter recipes, due/scheduled scans, recurring tickets from templates, manual custom action buttons, dry-runs and run history; CLI Jira/Confluence importer (CSV, REST, HTML; dry-run, field mapping, reports).

## 6. Administration & platform

- **Feedback board:** instance-wide `/feedback` outside workspaces with bug/feature posts, votes, replies, statuses, photos and admin moderation.
- **System administration:** separate `/admin` plane (system admins hold no workspace memberships) with overview, users, workspaces, activity aggregates, health, audit log, announcements, image/video/virus-scan/reaction-emoji settings, plus the operator CLI for workspace bootstrap, admin roles, 2FA and imports.
- **Localization and design:** English and Japanese UI via `next-intl` (user content untranslated), light/dark/system Warm Paper themes, installable PWA with online-only workspace data, interactive `/showcase`, runtime branding and dynamic social preview images.
- **Public surfaces and deployment:** landing page, `/docs` site with Japanese fallback/staleness notices, status pages, self-hosted Docker Compose and a documented serverless option using cron sweeps (video compression requires the worker).
- **Background jobs and mock API:** 13 pg-boss queues (email, digests, cleanup, video, webhooks, reminders, sprint cycles, automation scans) with `/api/jobs/*` sweep equivalents, plus a read-only mock fixture API and mock AI provider for demos and tests.

## Non-goals

Public sign-up, offline editing of workspace data, real-time co-editing, native mobile apps, per-workspace branding, a built-in AI provider, plugin marketplace and per-user behavior tracking are deliberately out of scope.
