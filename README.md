# Agile — Jira + wiki workspace

Agile is a self-hosted, invitation-only workspace where your team plans work
and keeps its knowledge in one place. Think of a Jira-style issue tracker and
a wiki in a single app, running on your own server so your data stays with
you.

## What it does

- **Issues and projects.** Create tasks, bugs and stories, assign them,
  comment, attach files and link related work.
- **Boards, backlog and sprints.** Plan sprints, drag cards between To do, In
  progress and Done, and review sprint reports with a burndown chart.
- **Wiki.** Write pages in shared spaces with version history, inline
  comments and links to issues.
- **Search and notifications.** Find issues and pages quickly (`⌘K`), and get
  notified about mentions, assignments and replies, in the app and by email.
- **Dev-tool integrations.** Link pull requests and branches from GitHub,
  GitLab, Gitea or Forgejo to issues, and send notifications to Slack, Discord
  or Teams.
- **AI assistance (bring your own server).** Connect an OpenAI-compatible AI
  server per workspace to draft issue descriptions; the API key is encrypted
  at rest.
- **English and Japanese.** The interface and emails are translated (service error messages are translated where they carry a catalog key;
  others fall back to English); what people write is never translated.
- **Controlled access.** There is no public sign-up. People join by
  invitation, sign in with an emailed code, and can turn on two-factor
  authentication; system admins manage the instance.
- **System admin area.** Operators manage users, workspaces, storage limits
  and site-wide announcements.
- **Installable.** The app can be installed on a computer or phone like a
  native app. It still needs an internet connection.

Signed-out visitors see a public overview page at `/` (a minimal sign-in
entry in Docker images; the full marketing page in dev/hosted builds);
signed-in users go straight to their workspaces. The look and feel follows the Warm Paper design
system (`/showcase` is the component catalogue). New to the terminology? See
`docs/glossary.md`.

## Who should read what

| If you are...                                   | Start here                                                                                                                        |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| A team member or workspace owner using the app  | `docs/user-guide.md`, then `docs/glossary.md` for unfamiliar words                                                                |
| An operator deploying or maintaining the server | `docs/docker.md` (self-hosted, step by step) or `docs/vercel.md` (serverless free tier), then `docs/runbook.md` and `docs/env.md` |
| A developer changing the code                   | `CONTRIBUTING.md`, then `docs/architecture.md` and `docs/decisions.md`                                                            |
| Deciding whether the product fits               | The "What it does" list above and "Deferred / explicitly out" in `docs/decisions.md`                                              |

## Quick start

You need Node 22+, pnpm 10 (`corepack enable`) and Docker. The fastest way to
a running app is the local Docker stack (step-by-step in
[`docs/docker.md`](docs/docker.md), Part A):

```bash
bash scripts/dev-up.sh   # Postgres, RustFS, Mailpit and the app, via Docker
pnpm install             # once, for host-side tooling (migrate/seed/tests)
pnpm migrate && pnpm seed  # load the rich demo workspace (see docs/docker.md A3)
```

Open http://localhost:4000 and sign in as `owner@example.test` — the
six-digit code is in Mailpit at http://localhost:11125. The component
showcase is at http://localhost:4000/showcase. Note that `pnpm dev` alone is
not enough on a fresh checkout: it also needs the database and demo data
above (host-only workflow is covered in “Local services” below).

Other commands:

```bash
pnpm tsc --noEmit     # type check
pnpm test             # unit + integration tests (needs local Postgres and app_test)
pnpm e2e              # Playwright specs (needs a running app seeded with `pnpm seed:base`)
pnpm build            # production build
pnpm start            # serve the production build
```

`pnpm test` expects the dedicated `app_test` database on the local Postgres
container; CI creates it before running the suite.

## Data and mock fixtures

All product screens read and write Postgres through server components,
server actions and route handlers. The in-memory fixtures are only served by
the read-only mock endpoint `/api/mock/[...path]` for demos and screenshot
smoke tests — there is no separate mock-server process.

```bash
# examples (with pnpm dev running):
# /api/mock/workspaces
# /api/mock/workspaces/demo
# /api/mock/me
# /api/mock/workspaces/demo/projects
# /api/mock/workspaces/demo/projects/ENG
# /api/mock/workspaces/demo/issues?project=DEMO
# /api/mock/workspaces/demo/meetings
# /api/mock/workspaces/demo/meetings?project=ENG
# /api/mock/workspaces/demo/issue/ENG-42
# /api/mock/workspaces/demo/spaces
# /api/mock/workspaces/demo/spaces/AUTH
# /api/mock/workspaces/demo/pages/DOCS
# /api/mock/workspaces/demo/pages/AUTH/pg-1
# /api/mock/workspaces/demo/pages/AUTH/pg-1/versions
# /api/mock/workspaces/demo/notifications
# /api/mock/workspaces/demo/members
# /api/mock/workspaces/demo/invites
# /api/mock/workspaces/demo/sessions
# /api/mock/workspaces/demo/storage
# /api/mock/workspaces/demo/people
# /api/mock/workspaces/demo/statuses
# /api/mock/workspaces/demo/types
# /api/mock/workspaces/demo/projects/ENG/fields
# /api/mock/workspaces/demo/projects/ENG/releases
# /api/mock/workspaces/demo/projects/ENG/components
# /api/mock/workspaces/demo/projects/ENG/labels
# /api/mock/workspaces/demo/projects/ENG/sprints
# /api/mock/workspaces/demo/projects/ENG/members
# /api/mock/workspaces/demo/projects/ENG/roadmap
# /api/mock/workspaces/demo/projects/ENG/issue-templates
# /api/mock/workspaces/demo/projects/ENG/baselines
# /api/mock/workspaces/demo/projects/ENG/meetings
# /api/mock/workspaces/demo/projects/ENG/access-requests
# /api/mock/workspaces/demo/issue/ENG-42/worklogs
# /api/mock/workspaces/demo/issue/ENG-42/attachments
# /api/mock/workspaces/demo/issue/ENG-42/watchers
# /api/mock/workspaces/demo/issue/ENG-42/checklists
# /api/mock/workspaces/demo/issue/ENG-42/devlinks
# /api/mock/workspaces/demo/issue/ENG-42/comments
# /api/mock/workspaces/demo/issue/ENG-42/comments/closed
# /api/mock/workspaces/demo/issue/ENG-42/comments/c-eng42-23/replies
# /api/mock/workspaces/demo/templates
# /api/mock/workspaces/demo/automation-runs
# /api/mock/workspaces/demo/project-templates
# /api/mock/workspaces/demo/integrations
# /api/mock/workspaces/demo/saved-filters
# /api/mock/workspaces/demo/dashboard
# /api/mock/workspaces/demo/search?q=login
# /api/mock/workspaces/demo/tokens
# /api/mock/workspaces/demo/webhooks
# /api/mock/workspaces/demo/deliveries
# /api/mock/workspaces/demo/automations
# /api/mock/invites/invite-demo-token
# /api/mock/admin
# /api/mock/admin/users
# /api/mock/admin/workspaces
# /api/mock/admin/audit
# /api/mock/admin/health
# /api/mock/admin/activity
# /api/mock/announcements
```

Once seeded (`pnpm seed`, see above), the local workspace is `MASS`: four
projects (`LK` LifeKarte, `ALT` Altair/AltairPOS, `FOM` Fomalhaut and
`KIKU` Kikuchat) with 48 issues, active and completed sprints and activity,
wiki space `HANDBOOK` (the MASS Handbook), the "MASS weekly" meeting, and
three demo users: `owner@example.test` (workspace owner), and
`member@example.test` and `viewer@example.test` (both ordinary members;
"viewer" is only a name, not a separate role). Login is invitation-only with
a six-digit email code; the local Mailpit catcher holds those emails.

The e2e specs were written against the minimal fixture, not the rich demo:
seed a fresh database with `pnpm seed:base` before `pnpm e2e` (the e2e global
setup refuses a database that has the demo projects). `SEED_PROFILE=demo` (or
`--profile=`) selects a profile for `pnpm seed`; the CLI defaults to `demo`,
while programmatic callers default to `base`.

## Local services

Postgres 16, RustFS (S3-compatible object store) and Mailpit run via Docker
Compose. `scripts/dev-up.sh` creates development-only secrets and starts the
stack with the `dev` profile. The full step-by-step for both the local stack
and a production server (including loading the sample data, and what to do
after the first launch) is in [`docs/docker.md`](docs/docker.md):

```bash
bash scripts/dev-up.sh
# Mailpit UI: http://localhost:11125
```

To run the app directly against local containers instead, `lib/env.ts`
defaults to Postgres on `localhost:55432` and SMTP on `localhost:11025`.
Apply migrations and seed demo data with `pnpm migrate` and `pnpm seed`.

## Screenshots

Capture the documented member/account/auth/sprint/wiki routes (desktop,
1280x900) with a deterministic seeded session:

```bash
pnpm screenshots
```

The script seeds the base profile (the documented routes are pinned to it), starts a temporary dev server on port 3100, logs
in with a generated one-time code, writes PNGs plus `report.json` to
`screenshots/` (gitignored). Admin pages are not currently screenshotted
because they need a system-admin session. Override the port with
`SCREENSHOT_PORT=3200 pnpm screenshots`; install Chromium once with
`pnpm exec playwright install chromium`.

The same command runs in the `screenshots` job of the CI workflow. `pnpm e2e`
needs the running dev stack (`DATABASE_URL`, optional `MAILPIT_URL`); the
Playwright suite is local-only and is not part of CI.

## CI and releases

- `.github/workflows/ci.yml` is the only workflow. On every push to
  `main`/`develop` and every pull request it runs, in parallel: `static`
  (Biome, typegen, typecheck), `unit` (Vitest with Postgres and RustFS),
  `docker` (build the image, then run its migration, CLI and app boot as a
  smoke test), `screenshots` (seeded routes on a temporary dev server) and
  `e2e` (production build, then Playwright with Postgres, RustFS and
  Mailpit). The `CI passed` job fails unless all of them succeeded; it is the
  one check branch protection needs.
- Publishing a GitHub release runs the same workflow on the tagged commit.
  `release-guard` requires a `vX.Y.Z[-suffix]` tag on a commit that is on
  `main`; once `CI passed` is green, `publish-image` uses `scripts/release.sh`
  to build and push `ghcr.io/<owner>/<repo>:<tag>` (plus `:latest` for stable
  releases). The image carries the deployment bundle at `/deploy` (Compose
  files, `Caddyfile`, `.env.example`, operator scripts), so installs work from
  the published image alone — no checkout needed (see `docs/docker.md` Part B).
- Actions are pinned to commit SHAs; bump a pin by hand when a release needs
  it.

## Documentation

- `docs/user-guide.md` — how to use the app as a member, owner or system admin, including installing it on a device (written for non-developers)
- `docs/features.md` — what the app does today, by area (capabilities in the codebase, including what is explicitly not included)
- `docs/glossary.md` — plain-language definitions of the terms used across the docs
- `docs/runbook.md` — deployment, releases, installable-app checks, backup, restore, rollback and admin bootstrap
- `docs/docker.md` — running with Docker, step by step: local dev stack, server setup, sample data, and what to do after the first launch
- `docs/vercel.md` — running on Vercel's free tier: Neon + R2 + Gmail setup, cron sweeps instead of the worker, first deploy, and free-tier limitations
- `docs/architecture.md` — runtime shape, request lifecycle, data model, core flows, admin operations, installable app
- `docs/decisions.md` — design choices and their rationale
- `docs/roadmap.md` — remaining plan (real-time co-editing) plus the shipped-phase appendix
- `docs/notifications.md` — what creates a notification and how it reaches you
- `docs/i18n.md` — adding strings, working with English and Japanese
- `docs/env.md` — app and operational environment variables
- `docs/ui-checklist.md` — manual visual review checklist
- `docs/audit-2026-12-13.md` — improvement-points audit: code, browser/UX and ops findings by severity
- `CONTRIBUTING.md` — setup, checks and commit conventions
- `.claude/skills/*/SKILL.md` — project rules for agents

`AGENTS.md` and `CLAUDE.md` are agent instructions and stay at the repository
root.
