# Agile architecture — illustrated guide

This folder expands [`docs/architecture.md`](../architecture.md) into a feature-by-feature guide with diagrams, sequence flows, state machines, schema sketches and screenshots. The goal is that anyone — a new developer, a designer, an operator or a reviewer — can trace **how each feature actually works** from the browser click to the database row and background job.

> **Start here:** [01 — System overview](01-overview.md) gives the 10,000-foot view. Every other part zooms into one area and links back to it.
>
> **日本語版:** [`docs/ja/architecture/README.md`](../ja/architecture/README.md)

## How to read these parts

The parts follow the path of a request through the system:

```mermaid
flowchart LR
    A["01 System overview<br/>topology & request lifecycle"] --> B["02 Identity & 03 Authorization<br/>who are you, what can you see"]
    B --> C["04 Data model<br/>where everything lives"]
    C --> D["05 Tickets · 06 Boards & sprints · 07 Wiki<br/>core product features"]
    D --> E["08 Attachments · 09 Search & UI<br/>media, findability & shell"]
    E --> F["10 Notifications & jobs<br/>async work"]
    F --> G["11 AI · 12 Integrations & API · 13 Personal, feedback & admin<br/>extended features"]
    G --> H["14 Testing & operations<br/>how it is verified and run"]
```

| Part | What it explains | Main figures |
| --- | --- | --- |
| [01 — System overview](01-overview.md) | Compose topology, proxies, request lifecycle, config, i18n, safe logging, repository map | Deployment flowchart, 8-step request sequence, layer diagram |
| [02 — Identity and sign-in](02-identity.md) | Invite-only accounts, email codes, magic links, OIDC, TOTP 2FA, recovery codes, sessions, deactivation, rate limits | Sign-in state machine, code/magic-link sequence, 2FA pending flow |
| [03 — Authorization and tenancy](03-authorization.md) | Two disjoint planes, `Ctx`, 37 actions, `can()`, 404 vs 403, project roles, wiki ACL, API tokens, DB backstops | Decision tree, role matrix, token lifecycle |
| [04 — Data model and database rules](04-data-model.md) | 91 tables in 13 groups, conventions, fractional ranking, soft delete, triggers, constraints, search indexes | Core ER diagram, trigger guard map, rank ordering figure |
| [05 — Tickets and collaboration](05-tickets-and-collaboration.md) | Number allocation, fields & custom fields, hierarchy, workflow rules, links, triage, threads, reactions, checklists, worklogs, activity | Create-ticket sequence, hierarchy/workflow state, comment thread model |
| [06 — Boards, backlog and sprints](06-boards-backlog-sprints.md) | Drag-and-drop board, ranked backlog, sprint lifecycle, `sprint_ticket_history`, burndown, scope changes, rollover, reports | Rank insertion figure, sprint state machine, history-to-report pipeline |
| [07 — Wiki and the shared editor](07-wiki-and-editor.md) | Spaces & ACL, nested page tree, TipTap capabilities, local drafts, three-way merge, versions/restore, links by id, backlinks, macros | Publish/merge flowchart, conflict block example, backlink transaction |
| [08 — Attachments and media](08-attachments-and-media.md) | Two-phase presigned upload, MIME/sniff/quota/ClamAV, permission-checked downloads, image policies, video processing, icons & avatars | Upload sequence, download sequence, parent & policy model |
| [09 — Search, navigation and UI](09-search-navigation-ui.md) | `tsvector` + trigram search, `⌘K` palette, URL-held view state, shell, Warm Paper design system, i18n, PWA, showcase | Search pipeline, shell layout, component/capability map |
| [10 — Notifications and background jobs](10-notifications-and-jobs.md) | Notification bus, SSE + polling, preferences, immediate emails & digests, 11 pg-boss handlers, serverless sweeps | Notification fan-out, SSE fallback loop, job dispatch diagram |
| [11 — AI and workspace chat](11-ai-and-chat.md) | BYO OpenAI-compatible provider, encrypted key, drafting previews, chat scopes, context assembly, `@` references, app help, file uploads, retention | Context assembly flowchart, chat request sequence, retention rules |
| [12 — Integrations, webhooks and automations](12-integrations-and-automations.md) | Inbound git/CI events, signature verification, idempotent processing, dev links, outbound HMAC webhooks, chat notifications, automations, `/api/v1` | Inbound event pipeline, outbound delivery/retry sequence, automation rule flow |
| [13 — Personal, feedback and system admin](13-personal-feedback-admin.md) | Private to-dos, day plan, team view, private notes, instance-wide feedback board, `.ics` feed, `/admin` plane, announcements, audit | Privacy boundary diagram, day-plan/team-view model, admin plane flow |
| [14 — Testing, mock API and operations](14-testing-operations.md) | Vitest against real Postgres, Playwright, screenshot job, CI gates, migrations, releases, backups/restore, mock API | Test pyramid, release/backup timeline, mock surface map |

## Feature → part lookup

Every feature listed in [`docs/features.md`](../features.md) has a home here:

| Feature | Part |
| --- | --- |
| Workspaces, projects, members, invites, roles, access requests, role presets | [02](02-identity.md), [03](03-authorization.md) |
| Passwordless sign-in, OIDC SSO/linking, TOTP 2FA, recovery codes, rate limits, session revocation | [02](02-identity.md) |
| Tickets, types, statuses, custom fields, labels, estimates, templates, CSV export | [05](05-tickets-and-collaboration.md) |
| Comments, threads, reactions, pinned summaries, checklists, worklogs, ticket links | [05](05-tickets-and-collaboration.md) |
| Workflow rules, blockers, triage, bulk edit, clone/move/reschedule, saved filters & views, activity feed, watchers | [05](05-tickets-and-collaboration.md), [09](09-search-navigation-ui.md) |
| Board, backlog, fractional ranking, sprints, burndown, velocity, auto cycles, roadmap, calendar, analytics reports, baselines | [06](06-boards-backlog-sprints.md) |
| Meetings, agenda pages, attendees, reminders, action items, meeting calendar | [06](06-boards-backlog-sprints.md), [10](10-notifications-and-jobs.md) |
| Wiki spaces, nested pages, ACL, drafts, three-way merge, versions/diff/restore, templates, backlinks, labels, review | [07](07-wiki-and-editor.md) |
| Shared TipTap editor, capability presets, mentions, `#KEY` chips, sketch/annotation/recording, draw.io/Mermaid/PlantUML | [07](07-wiki-and-editor.md), [09](09-search-navigation-ui.md) |
| Attachments, virus scanning, image policies, video compression, avatars, icons, storage browser | [08](08-attachments-and-media.md) |
| App shell, Home views, Dashboard, Project Overview, stars, full-text & Japanese search, `⌘K` palette, shortcuts | [09](09-search-navigation-ui.md) |
| Warm Paper, English/Japanese, PWA, `/showcase`, docs site, public pages, runtime branding | [09](09-search-navigation-ui.md) |
| In-app inbox, SSE bell, email, daily digest, due/stale reminders, preferences, `.ics` feed | [10](10-notifications-and-jobs.md) |
| Worker jobs, cleanup, reminders, sprint cycles, sweep endpoints | [10](10-notifications-and-jobs.md) |
| AI drafting & page summary, workspace chat, subject context, `@` references, chat files, app help, retention | [11](11-ai-and-chat.md) |
| REST API v1, API tokens, OpenAPI, mock fixture API | [12](12-integrations-and-automations.md), [14](14-testing-operations.md) |
| Inbound git/CI webhooks, dev links, outbound webhooks, chat notifications, automations, recipes, recurring tickets, Jira/Confluence importer | [12](12-integrations-and-automations.md), [14](14-testing-operations.md) |
| To-dos, day plan, team view, private notes | [13](13-personal-feedback-admin.md) |
| Feedback board, people profiles, system admin, announcements, instance settings, health, audit, CLI | [13](13-personal-feedback-admin.md) |
| Compose stacks, backups, migrations, tests and CI | [01](01-overview.md), [14](14-testing-operations.md) |

## Diagram conventions

- **Mermaid** diagrams are the primary figures. They render in GitHub, most Markdown viewers and the in-app docs viewer.
- **Sequence diagrams** show a real user action from browser to database to worker, with the exact module or table that performs each step.
- **State diagrams** show legal lifecycle transitions; dashed arrows mark side effects rather than direct transitions.
- **Screenshots** in `docs/screenshots/` show what the flow looks like in the product.
- Code paths are relative to the repository root (for example `lib/tickets/service.ts`). When a name is bolded it is the source-of-truth symbol to search for.

## Companion documents

| Document | Use it for |
| --- | --- |
| [`docs/architecture.md`](../architecture.md) | The concise architecture reference this guide expands |
| [`docs/features.md`](../features.md) | Complete, code-verified feature list by user-facing area |
| [`docs/permission-tree.md`](../permission-tree.md) | Complete, code-derived authorization decision tree and capability tables |
| [`docs/decisions.md`](../decisions.md) | Why the architecture made specific trade-offs |
| [`docs/behavior-reference.md`](../behavior-reference.md) | Exact behavior in edge cases, also used by AI app-help answers |
| [`docs/features.md`](../features.md) | The product feature checklist |
| [`docs/user-guide.md`](../user-guide.md) | Step-by-step usage with illustrated tutorial |
| [`docs/glossary.md`](../glossary.md) | Plain-language definitions of domain terms |
| [`docs/env.md`](../env.md), [`docs/docker.md`](../docker.md), [`docs/runbook.md`](../runbook.md) | Operator configuration, deployment and day-2 procedures |
