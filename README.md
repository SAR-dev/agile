# Agile

A self-hosted, invitation-only workspace that combines ticket tracking and a wiki. Runs on your own server so your team's data stays with you.

## Features

- **Tickets and projects.** Tasks, bugs, stories, epics and subtasks with assignees, comments, attachments, labels, custom fields and links between work.
- **Boards, backlog and sprints.** Drag-and-drop status changes, ranked backlog, sprint planning, completion with rollover, and burndown reports.
- **Wiki.** Spaces with access controls, nested pages, drafts, conflict-aware publishing, version history, comments and links to tickets.
- **Search and notifications.** Full-text search and a `⌘K` command palette, plus in-app and email notifications for mentions, assignments and replies.
- **Dev-tool integrations.** Link pull requests and branches from GitHub, GitLab, Gitea and Forgejo; send notifications to Slack, Discord and Teams; receive signed webhooks.
- **AI assistance (bring your own server).** Connect an OpenAI-compatible provider per workspace for drafting and chat, with encrypted API keys. No provider key ships with the app.
- **Personal planning.** Private to-dos, a daily plan, team timeline, due-date alerts and a personal `.ics` calendar feed.
- **English and Japanese.** The interface and emails are translated; content people write is never translated automatically.
- **Controlled access.** No public sign-up: people join by invitation and sign in with an emailed code or magic link. Optional TOTP 2FA with recovery codes, plus a separate system-admin area for operators.
- **Installable.** Can be installed as a PWA on desktop or mobile; workspace data stays online-only.

Signed-out visitors see the public overview at `/`. Signed-in users go to `/w`. The UI follows the Warm Paper design system; `/showcase` is the component catalogue.

## Find the right guide

| Audience | Start with |
| --- | --- |
| Team members and workspace owners | [`docs/user-guide.md`](docs/user-guide.md), then [`docs/glossary.md`](docs/glossary.md) |
| Operators deploying or maintaining a server | [`docs/docker.md`](docs/docker.md), [`docs/cloudflare.md`](docs/cloudflare.md), [`docs/runbook.md`](docs/runbook.md), [`docs/env.md`](docs/env.md) |
| Developers | [`CONTRIBUTING.md`](CONTRIBUTING.md), [`docs/architecture.md`](docs/architecture.md), [`docs/decisions.md`](docs/decisions.md) |
| Evaluating the product | Features above and [`docs/decisions.md`](docs/decisions.md#non-goals) |

## Quick start

Requirements: Node 22+, pnpm 10 (`corepack enable`) and Docker.

```bash
bash scripts/stack.sh dev up      # Postgres, RustFS and Mailpit
pnpm install                      # host-side tooling
pnpm migrate && pnpm seed         # apply migrations and load demo data
pnpm dev                          # app on http://localhost:4000
```

Sign in as `owner@example.test`; the six-digit code arrives in Mailpit at `http://localhost:11125`. The component showcase is at `/showcase`.

Common checks:

```bash
pnpm tsc --noEmit   # type check
pnpm test           # Vitest (needs local Postgres and an app_test database)
pnpm build          # production build
pnpm start          # serve the production build
pnpm e2e            # Playwright (needs a running production build; local only)
```

`pnpm test` uses the dedicated `app_test` database on the local Postgres container. See [`docs/docker.md`](docs/docker.md) for the three local stacks and [`docs/testing`](CONTRIBUTING.md) for the test workflow.

## Services and demo data

Postgres 16 (data and search), RustFS (S3-compatible attachment storage) and Mailpit (local email catcher) run through Docker Compose. `scripts/stack.sh` manages three separate stacks: `dev` (services only, app on the host), `local` (source build) and `prod` (published image).

The `pnpm seed` fixture creates workspace `demo`, project `DEMO`, wiki space `DOCS`, a sample sprint and meeting, and four users:

| Email | Role |
| --- | --- |
| `owner@example.test` | Workspace owner |
| `member@example.test` | Workspace member |
| `viewer@example.test` | Workspace member (the name is not a role) |
| `admin@example.test` | System admin (no workspace membership) |

There is no separate mock-server process. Product screens use Postgres; the read-only fixture API at `/api/mock/[...path]` serves stable shapes for demos, the screenshot job and tests. Example endpoints:

```text
/api/mock/workspaces
/api/mock/workspaces/demo
/api/mock/me
/api/mock/workspaces/demo/projects
/api/mock/workspaces/demo/projects/ENG
/api/mock/workspaces/demo/tickets?project=DEMO
/api/mock/workspaces/demo/meetings
/api/mock/workspaces/demo/meetings?project=ENG
/api/mock/workspaces/demo/ticket/ENG-42
/api/mock/workspaces/demo/spaces
/api/mock/workspaces/demo/spaces/AUTH
/api/mock/workspaces/demo/pages/DOCS
/api/mock/workspaces/demo/pages/AUTH/pg-1
/api/mock/workspaces/demo/pages/AUTH/pg-1/versions
/api/mock/workspaces/demo/notifications
/api/mock/workspaces/demo/members
/api/mock/workspaces/demo/invites
/api/mock/workspaces/demo/sessions
/api/mock/workspaces/demo/storage
/api/mock/workspaces/demo/people
/api/mock/workspaces/demo/statuses
/api/mock/workspaces/demo/types
/api/mock/workspaces/demo/projects/ENG/fields
/api/mock/workspaces/demo/projects/ENG/releases
/api/mock/workspaces/demo/projects/ENG/components
/api/mock/workspaces/demo/projects/ENG/labels
/api/mock/workspaces/demo/projects/ENG/sprints
/api/mock/workspaces/demo/projects/ENG/members
/api/mock/workspaces/demo/projects/ENG/roadmap
/api/mock/workspaces/demo/projects/ENG/ticket-templates
/api/mock/workspaces/demo/projects/ENG/baselines
/api/mock/workspaces/demo/projects/ENG/meetings
/api/mock/workspaces/demo/projects/ENG/access-requests
/api/mock/workspaces/demo/ticket/ENG-42/worklogs
/api/mock/workspaces/demo/ticket/ENG-42/attachments
/api/mock/workspaces/demo/ticket/ENG-42/watchers
/api/mock/workspaces/demo/ticket/ENG-42/checklists
/api/mock/workspaces/demo/ticket/ENG-42/devlinks
/api/mock/workspaces/demo/ticket/ENG-42/comments
/api/mock/workspaces/demo/ticket/ENG-42/comments/closed
/api/mock/workspaces/demo/ticket/ENG-42/comments/c-eng42-23/replies
/api/mock/workspaces/demo/templates
/api/mock/workspaces/demo/automation-runs
/api/mock/workspaces/demo/project-templates
/api/mock/workspaces/demo/integrations
/api/mock/workspaces/demo/saved-filters
/api/mock/workspaces/demo/dashboard
/api/mock/workspaces/demo/search?q=login
/api/mock/workspaces/demo/tokens
/api/mock/workspaces/demo/webhooks
/api/mock/workspaces/demo/deliveries
/api/mock/workspaces/demo/automations
/api/mock/invites/invite-demo-token
/api/mock/admin
/api/mock/admin/users
/api/mock/admin/workspaces
/api/mock/admin/audit
/api/mock/admin/health
/api/mock/admin/activity
/api/mock/announcements
```

## Test status

<!-- TEST-STATS:START -->
Updated: 2026-12-27 (generated by `pnpm test` and `pnpm e2e`; coverage is statements / branches / functions / lines across `lib/**` and `components/**`).

| Suite | Tests | Passed | Failed | Coverage |
| --- | ---: | ---: | ---: | --- |
| Vitest (unit + integration) | 3,082 | 3,082 | 0 | 73.02% / 66.51% / 67.92% / 76.06% |
| Playwright (e2e) | 304 | 301 | 2 | — |
<!-- TEST-STATS:END -->

## Screenshots, CI and releases

`pnpm screenshots` captures the documented member, account, auth, sprint and wiki routes at 1280×900 using the seeded fixture. It starts a temporary dev server on port 3100, signs in with a generated one-time code and writes PNGs plus `report.json` to the gitignored `screenshots/` directory. Install Chromium once with `pnpm exec playwright install chromium`; override the port with `SCREENSHOT_PORT=3200`.

`.github/workflows/ci.yml` runs Biome, typecheck, Vitest, a Docker image smoke test, the screenshot job and the Playwright suite on pushes and pull requests to `main` and `develop`. Publishing a GitHub release runs `scripts/release.sh` to build and push `ghcr.io/<owner>/<repo>:<tag>` (plus `:latest` for stable releases). The image includes a deployment bundle at `/deploy`, so servers can install from the image alone.

## Documentation

| Guide | Covers |
| --- | --- |
| [`docs/user-guide.md`](docs/user-guide.md) | Day-to-day use for members, owners and system admins |
| [`docs/features.md`](docs/features.md) | What the app does, by area, and what is deliberately excluded |
| [`docs/glossary.md`](docs/glossary.md) | Plain-language definitions |
| [`docs/docker.md`](docs/docker.md) | Docker Compose setup, local and server |
| [`docs/cloudflare.md`](docs/cloudflare.md) | HTTPS via a Cloudflare Tunnel |
| [`docs/runbook.md`](docs/runbook.md) | Releases, backup, restore, rollback, health checks |
| [`docs/env.md`](docs/env.md) | Environment variables and secret handling |
| [`docs/architecture.md`](docs/architecture.md) | Runtime shape, request lifecycle, data model, core flows |
| [`docs/decisions.md`](docs/decisions.md) | Design choices and their rationale |
| [`docs/roadmap.md`](docs/roadmap.md) | Remaining work |
| [`docs/notifications.md`](docs/notifications.md) | Notifications and digests |
| [`docs/i18n.md`](docs/i18n.md) | English/Japanese strings and translations |
| [`docs/permission-tree.md`](docs/permission-tree.md) | Authorization decision tree |
| [`docs/ui-checklist.md`](docs/ui-checklist.md) | Manual visual review checklist |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Setup, checks and commit conventions |

Japanese translations live in `docs/ja/`. `AGENTS.md` and `CLAUDE.md` hold agent instructions at the repository root.
