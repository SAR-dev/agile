# Feature list

This page is a friendly snapshot of what Agile can do today (based on the code on `main`).

If you want the "how do I use this?" version, see the [User guide](user-guide.md). For technical background, see [Architecture](architecture.md) and [Runbook](runbook.md).

## Workspaces, projects, and access

- **Workspaces** for teams/organizations, with projects, wiki spaces, members, and settings.
- **Projects** with keys (like `ENG`), settings, archive, and templates/presets.
- **Workspace roles**: owner and member.
- **Invites** by email (invitation-only; no public sign-up).
- **Project access controls**:
  - Open to all workspace members by default
  - Optional restricted projects with per-project roles: lead, member, viewer
- **Access requests** for restricted projects.
- **Project components and releases** for organizing and planning work.

## Tickets and planning

- **Tickets** (tasks, bugs, stories, epics, subtasks) with assignees, watchers, priorities, labels, estimates, due dates, components, and releases.
- **Rich ticket pages** with folded sections, inline editing, comments, attachments, links, and activity.
- **Custom statuses and ticket types** (workspace-managed).
- **Custom fields** per project (text, number, select, user, date, checkbox).
- **Comments and reactions** with threaded replies, mentions, and rich text.
- **Tidy discussions**: close and reopen finished threads, and pin one thread per ticket as the summary.
- **Checklists** and **worklogs**.
- **Attachments** on tickets, comments, pages, and meetings (permission-checked, S3-compatible storage).
- **Ticket links** (blocks/relates/duplicates) and dev links (PRs/branches from supported Git providers).
- **Diagrams** in wiki/tickets (draw.io embed when configured), plus Mermaid/PlantUML support in editor content.
- **Rich editor** shared across wiki/tickets/comments (with feature-appropriate tools per surface), including mentions, ticket chips, media, code blocks, and more.
- **Workflow rules** and blocking enforcement (including transition rules and required fields).
- **Ticket templates** and **CSV export**.
- **Soft delete** for recoverable content.

## Boards, backlog, sprints, and delivery views

- **Board** with drag-and-drop status changes (and explicit submit flow for moves).
- **Backlog** with ranked ordering and sprint planning.
- **Sprints**: create, start, complete, rollover unfinished work, and keep history.
- **Sprint reports** with burndown, scope changes, and CSV export.
- **Epics view** for progress across child tickets.
- **Roadmap** timeline (epics/tickets/subtasks, dependencies, drag/resize scheduling).
- **Calendar** for dated tickets.
- **Meetings** (workspace-level, optional project tag) with agenda pages, attendees, outcomes, action items, calendar views, and ticket conversion.
- **Baselines** (snapshots and diffs of filtered ticket sets).
- **Triage queue** for integration/API-created tickets.
- **Reports** for flow/team/plan metrics (aging, cycle/lead time, throughput, workload, sprint commitment, estimate vs logged time, etc.).

## Wiki

- **Spaces** with access controls and starring.
- **Hierarchical pages** with rich-text editing.
- **Drafts and publish flow** (including conflict-aware merge behavior).
- **Version history** with restore.
- **Templates** (built-in and custom per space).
- **Page links, backlinks, ticket refs, labels, comments, reactions, attachments**.
- **Closed and pinned comment threads** on pages, the same as on tickets.
- **Page-level permissions** (optional) on top of space access.
- **Print view** and page view counters.
- **Verification/review tools** (page owners, review due dates, stale-content views).

## Personal productivity

- **To-do list** (private per user/workspace), with links back to source items.
- **Day plan** (daily plan) with timers, notes, carryover, and reports.
- **Team view** (day timeline) for shared visibility (hidden items stay private).

## Notifications and digests

- **In-app notifications** (bell + inbox) with read/snooze/archive flows.
- **Email notifications** and **daily digests** (depending on deployment/worker setup).
- **Per-user notification preferences**.
- **Due-date alerts**.
- **Personal calendar feed** (`.ics`) for due work and attended meetings.

## Integrations, API, and automation

- **REST API v1** (workspace-scoped bearer tokens, read/write scopes).
- **OpenAPI document** at `/api/v1/openapi.json`.
- **Outbound webhooks** (signed deliveries, retry/logging).
- **Chat notifications** (Slack/Discord/Teams-compatible destinations).
- **Inbound webhooks** for supported Git providers (and generic HMAC-verified endpoints), with a recent-delivery list per endpoint.
- **CI results** from GitHub and GitLab on linked pull/merge requests and commits.
- **Automations** (trigger + conditions + actions), including schedules and manual runs.
- **Jira/Confluence importer** (CLI migration tool).

## AI assistance (bring your own server)

- **Per-workspace AI configuration** for OpenAI-compatible endpoints.
- **Encrypted API key storage**.
- **AI drafting helpers** for ticket descriptions (and related AI-assisted flows) with user review before saving.
- No built-in AI provider key is shipped by the app.

## Identity, accounts, and security

- **Invitation-only access** (no public signup).
- **Passwordless sign-in** (email code + magic link).
- **Optional SSO (OIDC)** (when configured).
- **Optional 2FA (TOTP)** with recovery codes.
- **Session management** (view/revoke sessions).
- **Account settings** for profile, security, notifications, and workspaces.
- **User deactivation** by system admins (sessions/tokens invalidated).

## System admin tools

- Overview, users, workspaces, activity, health, audit, announcements.
- Image/video processing, virus scanning and reaction emoji settings.
- Admin-only controls are separate from workspace membership: admins hold none.

## Platform and experience

- **English and Japanese UI** (content users write is not auto-translated).
- **Installable app (PWA)** with online-only behavior for workspace data.
- **Keyboard-friendly navigation** and command palette.
- **Warm Paper** design system.
- **Public pages** (landing, docs, showcase) and social preview metadata.
- **Self-hosted Docker deployment** and documented Vercel serverless option.
- **Read-only mock API** for demos/tests.
- **AI chat assistant** (when a workspace configures an OpenAI-compatible provider): available as an "Ask AI" (cat icon) right sidebar (slide-over on screens under 768px) from the top bar of project pages and as a full screen view (the "AI chat" rail item, `/w/[ws]/chat`) with a project picker ("No project" reads no workspace data) and the history of all your chats beside it, each labelled with its project, ticket or page; folders are shared across the workspace, with streamed replies, suggested prompts, copy, new chat, and a history list to reopen or delete past chats; history saved on the server, private to its author and deleted 90 days after the last message; on a ticket (full page or side panel) the chat is about that ticket: it reads the ticket, its comments, parent, child and linked tickets and the wiki pages that mention it or are linked from its description (only what you may open, one link deep), continues your last chat about it, and shows that list above the message box, where it can be removed; a published wiki page has the same: it reads the page, its open comments, child pages, linked pages and mentioned tickets, and the chat belongs to the space's project, or to none; type `@` to attach up to 5 tickets (this project) or published wiki pages you can read, and context covering project tickets, active sprint, mentioned ticket comments, and recent accessible workspace wiki pages.

## Intentionally not included

- Public sign-up
- Offline editing of workspace data
- Built-in AI provider (the app uses a workspace-configured OpenAI-compatible provider)
- Native mobile apps
- Plugin marketplace
- Real-time co-editing
- Per-user behavior tracking
