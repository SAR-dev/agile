# Features

A snapshot of what Agile provides today. For step-by-step usage, see the [User guide](user-guide.md); for technical background, see [Architecture](architecture.md).

## Workspaces, projects and access

- **Workspaces** contain projects, wiki spaces, members and settings.
- **Projects** have keys (for example `ENG`), settings, templates, components and releases.
- **Workspace roles:** owner and member.
- **Invitation-only access** by email; no public sign-up.
- **Project access:** open to all workspace members by default, or restricted with per-project roles (lead, member, viewer) and access requests.
- **Access control** is documented as a [decision tree](permission-tree.md).

## Tickets and planning

- **Ticket types:** task, bug, story, epic and subtask, with workspace-managed statuses.
- **Ticket fields:** assignee, watchers, priority, labels, estimate, due date, component, release and per-project custom fields (text, number, select, user, date, checkbox).
- **Rich text:** shared TipTap editor for descriptions, wiki pages and comments, with mentions, ticket chips, media, code blocks and diagrams (draw.io embed when configured, plus Mermaid and PlantUML in editor content).
- **Collaboration:** threaded comments with reactions, mentions, close/reopen threads, one pinned summary thread per ticket, checklists and worklogs.
- **Attachments** on tickets, comments, pages and meetings, permission-checked and stored in S3-compatible object storage.
- **Links:** ticket relations (blocks, relates, duplicates) and dev links to pull requests and branches.
- **Workflow rules** with transition checks, blocking enforcement and required fields.
- **Ticket templates**, CSV export and soft delete for recoverable content.

## Boards, backlog and sprints

- **Board** with drag-and-drop status changes.
- **Backlog** with fractional ranking and sprint planning.
- **Sprints:** create, start, complete and roll over unfinished work, with history.
- **Sprint reports** with burndown, scope changes and CSV export.
- **Delivery views:** epics view, roadmap timeline, calendar, triage queue, meetings with action items, baselines, and flow/team/plan reports.

## Wiki

- **Spaces** with access controls and starring.
- **Hierarchical pages** with drafts, conflict-aware publishing and version history with restore.
- **Templates** (built-in and custom per space).
- **Page links, backlinks, ticket references, labels, comments, reactions and attachments.**
- **Closed and pinned comment threads**, as on tickets.
- **Page-level permissions**, print view, view counters and verification/review tools.

## Personal productivity

- **To-do list**, private per user and workspace, with links back to source items.
- **Day plan** with timers, notes, carryover and reports.
- **Team view** for shared day timelines; hidden items stay private.
- **Private notes** (`/notes`): one notebook per user with a wiki-style text and formatting editor, title, excerpt and date in a drag-sorted list, and no uploads, embeds or sharing.

## Notifications

- In-app inbox with read, snooze and archive; email notifications and daily digests.
- Per-user preferences and due-date alerts.
- Personal `.ics` calendar feed for due work and attended meetings.

## Integrations, API and automation

- **REST API v1** with workspace-scoped bearer tokens and read/write scopes; OpenAPI document at `/api/v1/openapi.json`.
- **Outbound webhooks** with signed deliveries, retries and delivery logs.
- **Chat notifications** to Slack, Discord and Teams-compatible destinations.
- **Inbound webhooks** from supported Git providers and generic HMAC-verified endpoints, with a recent-delivery list.
- **CI results** from GitHub and GitLab matched to linked pull/merge requests and commits.
- **Automations** with triggers, conditions, actions, schedules and manual runs.
- **Jira/Confluence importer** (CLI migration tool).

## AI assistance (bring your own server)

Each workspace can connect one OpenAI-compatible provider with an encrypted API key. No provider key ships with the app.

- **AI drafting** for ticket descriptions and related flows, reviewed before saving.
- **Workspace AI chat** at `/w/[ws]/chat`, with a project picker (including "No project"): streamed replies, suggested prompts, copy, folders shared across the workspace, and a private history of your chats labelled by project, ticket or page. Project leads can give the assistant its own name per project.
- **Context-aware chat** from a ticket page or side panel (ticket, comments, parent, children, linked tickets and mentioning wiki pages, filtered by your access) or a published wiki page (page, open comments, child pages, linked pages and mentioned tickets).
- **App help:** ask how to do something in Agile, or why an action was refused. Answers come from the user guide and behavior reference, take your role into account and link to the guide section.
- **References:** type `@` to attach up to five readable tickets or published wiki pages.
- **File uploads** in chat: text always; PDFs and images only when a workspace owner enables each switch.

## Identity, accounts and security

- Invitation-only accounts; passwordless sign-in by email code or magic link.
- Optional OIDC single sign-on and optional TOTP 2FA with recovery codes.
- Session management (view and revoke) and account settings for profile, security, notifications and workspaces.
- User deactivation by system admins, which invalidates sessions and API tokens.

## System administration

- Overview, users, workspaces, activity, health, audit and announcements.
- Image/video processing, virus scanning and reaction emoji settings.
- System admins hold no workspace memberships; admin controls are a separate plane.

## Platform

- English and Japanese UI, with user-authored content left untranslated.
- Installable PWA with online-only workspace data.
- Keyboard-friendly navigation and command palette; Warm Paper design system.
- Public pages (landing, docs, showcase), social preview metadata, self-hosted Docker deployment and a documented serverless option.
- Read-only mock API for demos and tests.

## Non-goals

- Public sign-up
- Offline editing of workspace data
- Built-in AI provider
- Native mobile apps
- Plugin marketplace
- Real-time co-editing
- Per-user behavior tracking
