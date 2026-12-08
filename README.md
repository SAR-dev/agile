# Agile — Jira + wiki workspace

A self-hosted, invitation-only workspace with issues, sprints and a wiki. Signed-out visitors see a public marketing page at `/`; signed-in users are redirected to their workspaces. The UI follows the Warm Paper design system (`/showcase` is the component catalogue).

## Quick start

Requires Node 22+ and pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm dev
```

Open http://localhost:4000. The component showcase is at http://localhost:4000/showcase.

Other commands:

```bash
pnpm tsc --noEmit     # type check
pnpm test             # unit + integration tests (needs local Postgres and app_test)
pnpm e2e              # Playwright specs (needs a running app with seeded data)
pnpm build            # production build
pnpm start            # serve the production build
```

`pnpm test` expects the dedicated `app_test` database on the local Postgres container; CI creates it before running the suite.

## Data and mock fixtures

All product screens read and write Postgres through server components, server actions and route handlers. The in-memory fixtures are only served by the read-only mock endpoint `/api/mock/[...path]` for demos and screenshot smoke tests — there is no separate mock-server process.

```bash
# examples (with pnpm dev running):
# /api/mock/workspaces
# /api/mock/workspaces/demo
# /api/mock/me
# /api/mock/workspaces/demo/projects
# /api/mock/workspaces/demo/issues?project=DEMO
# /api/mock/workspaces/demo/issue/ENG-42
# /api/mock/workspaces/demo/spaces
# /api/mock/workspaces/demo/pages/DOCS
# /api/mock/workspaces/demo/notifications
# /api/mock/admin
# /api/mock/admin/users
# /api/mock/admin/workspaces
# /api/mock/admin/audit
# /api/mock/admin/health
# /api/mock/announcements
```

The seeded local workspace is `demo`, project `DEMO`, users `owner@example.test`, `member@example.test` and `viewer@example.test`. Login is invitation-only with a six-digit email code; the local Mailpit catcher holds those emails.

## Local services

Postgres 16, RustFS (S3-compatible object store) and Mailpit run via Docker Compose. `scripts/dev-up.sh` creates development-only secrets and starts the stack with the `dev` profile:

```bash
bash scripts/dev-up.sh
# Mailpit UI: http://localhost:11125
```

To run the app directly against local containers instead, `lib/env.ts` defaults to Postgres on `localhost:55432` and SMTP on `localhost:11025`. Apply migrations and seed demo data with `pnpm migrate` and `pnpm seed`.

## Screenshots

Capture the documented member/account/auth/sprint/wiki routes (desktop, 1280x900) with a deterministic seeded session:

```bash
pnpm screenshots
```

The script seeds demo data, starts a temporary dev server on port 3100, logs in with a generated one-time code, writes PNGs plus `report.json` to `screenshots/` (gitignored). Admin pages are not currently screenshotted because they need a system-admin session. Override the port with `SCREENSHOT_PORT=3200 pnpm screenshots`; install Chromium once with `pnpm exec playwright install chromium`.

The same command runs in the **Mock server smoke** CI workflow. `pnpm e2e` needs the running dev stack (`DATABASE_URL`, optional `MAILPIT_URL`); CI starts its own Postgres, RustFS, Mailpit, app and worker for that job.

## CI and releases

- `.github/workflows/ci.yml` runs Biome, typegen/typecheck, unit tests, build and Docker build, then a Playwright job with Postgres, RustFS and Mailpit services.
- `.github/workflows/mock-server.yml` captures all screenshot routes.
- Publishing a GitHub release runs `.github/workflows/release.yml`, which uses `scripts/release.sh` to build and push `ghcr.io/<owner>/<repo>:<tag>` (plus `:latest` for stable releases).

## Documentation

- `docs/architecture.md` — runtime shape, request lifecycle, data model, core flows, admin operations
- `docs/user-guide.md` — how to use the app as a member, owner or system admin
- `docs/decisions.md` — design choices and their rationale
- `docs/runbook.md` — deployment, backup, restore, rollback and admin bootstrap
- `env.md` — app and operational environment variables
- `UI_CHECKLIST.md`, `TEST_CHECKLIST.md` — manual UI and browser-scenario checklists
- `CONTRIBUTING.md` — setup, checks and commit conventions
- `.claude/skills/*/SKILL.md` — project rules for agents

`AGENTS.md` and `CLAUDE.md` are agent instructions and stay at the repository root.
