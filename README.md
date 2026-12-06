# Agile — Jira + wiki workspace

A self-hosted, invitation-only workspace with issues, sprints and a wiki. The UI follows the "Warm Paper" design system; see `/showcase` for the component catalogue.

## Quick start

Requires Node 22+ and pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm dev
```

Open http://localhost:3000. The component showcase is at http://localhost:3000/showcase.

Other commands:

```bash
pnpm tsc --noEmit     # type check
pnpm test             # unit + integration tests (needs local Postgres)
pnpm build            # production build
pnpm start            # serve the production build
```

## Mock server / mock data

Issues, board, wiki and later screens still use an in-memory mock API while their real backends are phased in. There is no separate mock-server process: it is served by the Next app at `/api/mock/[...path]`.

```bash
pnpm dev
# example endpoints:
# http://localhost:3000/api/mock/workspaces
# http://localhost:3000/api/mock/workspaces/demo/projects
# http://localhost:3000/api/mock/workspaces/demo/issues?project=DEMO
```

The seeded local workspace is `demo`, project `DEMO`, user `owner@example.test`. Invitation-only login uses a six-digit email code; the local Mailpit catcher shows those emails.

## Local services

Postgres (pgvector), MinIO and Mailpit run via Docker Compose. `scripts/dev-up.sh` creates development-only secrets and starts the stack with the `dev` profile:

```bash
bash scripts/dev-up.sh
# Mailpit UI: http://localhost:11125
```

To run the app directly against local containers instead, `lib/env.ts` defaults to Postgres on `localhost:55432` and SMTP on `localhost:11025`.

Apply migrations and seed demo data:

```bash
pnpm migrate
pnpm seed
```

## Screenshots

Capture every planned page (desktop, 1280x900) with a deterministic seeded session:

```bash
pnpm screenshots
```

The script seeds demo data, starts a temporary dev server on port 3100, logs in with a generated one-time code, visits every route from `docs/pages-plan.md`, and writes PNGs plus a `report.json` to `screenshots/` (gitignored). Override the port with `SCREENSHOT_PORT=3200 pnpm screenshots`. Playwright's Chromium must be installed once with `pnpm exec playwright install chromium`.

The same command runs in the **Mock server smoke** CI workflow on every push and PR, with a temporary Postgres service; any failing route fails the job, and the screenshots are uploaded as a build artifact.

## Documentation

- `docs/project-plan.md` — scope, schema and phase-by-phase implementation plan
- `docs/pages-plan.md` — complete page inventory
- `docs/PHASE.md` — current phase and handover notes
- `ui-components.md` — UI component checklist
- `CONTRIBUTING.md` — setup, checks and commit conventions
- `docs/runbook.md` — deployment, backup, restore and rollback

`AGENTS.md` and `CLAUDE.md` are agent instructions and stay at the repository root.
