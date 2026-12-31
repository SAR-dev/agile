# 14 — Testing, mock API and operations

The architecture is verified against **real infrastructure**: Vitest uses a dedicated Postgres database and RustFS bucket (no database mocks), Playwright uses a production build with seeded data, Mailpit and the worker, and CI checks schema, migrations, formatting, types, coverage, a Docker image smoke test and a Compose backup/restore round trip.

## Test pyramid and checks

```mermaid
flowchart TB
    E2E["Playwright (pnpm e2e)<br/>local-only: production build + seeded app_e2e<br/>+ Mailpit + worker"]
    Int["Vitest (pnpm test)<br/>real app_test Postgres + RustFS<br/>tests/global-setup.ts applies migrations<br/>tests/factories/*: createUser, createWorkspace,<br/>createProject, createTicket, createSprint, resetTestDb"]
    Unit["Unit / pure logic<br/>lib/rank, wiki merge, token limit,<br/>report folds, URL guards"]
    Contract["Static & contract gates<br/>Biome · tsc --noEmit · migration & schema checks<br/>code-health checks · dependency audit · i18n parity"]
    E2E --> Int --> Unit
    Contract -. "runs in CI on every PR" .-> Int
```

Authorization tests follow a fixed pattern: **unauthenticated rejection, cross-workspace 404, member/owner behavior and invalid input**. Coverage uses V8 with path-specific ratchets and JSON reporters that feed the README test-stats table.

| Command | Needs | Purpose |
| --- | --- | --- |
| `pnpm biome ci .` | — | Format and lint |
| `pnpm tsc --noEmit` | — | Type check |
| `pnpm test --coverage` | Dev stack + `app_test` database | Vitest integration and unit suite |
| `pnpm build` | — | Production build |
| `pnpm e2e` | Production build on port 4000, Mailpit, `pnpm seed:base` | Playwright browser suite (local only) |
| `pnpm screenshots` | Chromium via `pnpm exec playwright install chromium` | Captures every route in `scripts/screenshots.ts` at 1280×900 |

Screenshots feed the illustrated tutorial via `scripts/update-user-guide-tutorial.mjs --from-screenshots` in both English and Japanese. There is **one development seed fixture** shared by unit tests, e2e and the screenshot job; its exact row counts are pinned by `tests/demo/base-seed.test.ts`.

## Read-only mock fixture API

```mermaid
flowchart LR
    Demo["Demos · screenshot job · tests"] --> Route["/api/mock/[...path] GET<br/>404 in production unless ALLOW_MOCK_API=1"]
    Route --> API["lib/mock/api.ts mockApi()"]
    API --> Data["lib/mock/data/*<br/>+ lib/mock/types.ts"]
    API --> Alias["Aliases: demo→acme · DEMO→ENG · DOCS→AUTH"]
    Route --> AI["/api/mock/ai/v1/chat/completions"]
    Docs["docs/mock-api.md endpoint list"] -. "asserted by tests/mock-api.test.ts<br/>and tests/mock-route.test.ts" .-> Route
```

The mock is a **read-only fixture surface** with no separate server process; product screens use Postgres. Every documented endpoint is asserted by tests, including unknown-workspace/unknown-key 404 and empty cases. Intentionally excluded: all mutations, JQL parsing, meeting action items and detail views, personal to-dos, day plan, team view, saved AI chats, feedback board, personal `.ics` feed, and the known gaps listed in [`AGENTS.md`](../../AGENTS.md) (relations/activity, burndown series, wiki comments/reactions/backlinks, notification preferences, workspace AI settings fixture, account 2FA fields).

## Health, migrations and releases

`/api/health` is the external uptime target: IP rate limit 60/min, then parallel checks of `SELECT 1`, migration count (`drizzle.__drizzle_migrations` vs `_journal.json`) and storage bucket (`ensureBucket`, 2.5 s timeout). It returns `200 {status:"ok"}` or `503 {status:"unavailable", checks}` with `Cache-Control: no-store`. Worker liveness is separate (heartbeat file every 30 s); `/admin/health` adds pg-boss job state counts and RustFS `/minio/health/live`.

```mermaid
timeline
    title Release and day-2 operations
    section Build
        CI gates : dependency audit + Biome + tsc : migrations & schema : Vitest + coverage
        Publish : ghcr.io/OWNER/REPO:TAG + :latest : deployment bundle at /deploy
    section Deploy
        One-off migration container : node migrate.js (never app startup)
        Restart : app + worker on the new image
        Optional : scripts/deploy-blue-green.sh (no destructive migrations during cutover)
    section Backups
        Nightly : pg_dump + RustFS sync scheduled on the host
        Monthly : verified restore into a scratch environment
        Rollback : previous image + matching migration state (see Runbook)
```

Migrations are **applied manually as a one-off container before restarting `app` and `worker`**; never rely on app startup to migrate. Applied migrations are never rewritten — changes go through a forward migration. Destructive changes require human review and are forbidden during blue/green cutover.

## Where to start for a change

| Change | Start here |
| --- | --- |
| New page or route | `app/w/[ws]/...`, `components/shell/nav-items.ts`, `scripts/screenshots.ts`, check the mock API |
| Ticket behavior | `lib/tickets/*`, `components/tickets/*`, [05](05-tickets-and-collaboration.md) |
| Sprint or ranking logic | `lib/sprints/*`, `lib/rank.ts`, [06](06-boards-backlog-sprints.md) |
| Wiki or editor | `lib/wiki/*`, `components/wiki/editor/*`, [07](07-wiki-and-editor.md) |
| Attachments or media | `lib/attachments/*`, `lib/images/*`, `lib/videos/*`, `worker.js`, [08](08-attachments-and-media.md) |
| Permissions | `lib/permissions/can.ts` (+ tests), [`docs/permission-tree.md`](../permission-tree.md), [03](03-authorization.md) |
| Database schema | `db/schema/*`, new migration in `db/migrations/*`, [04](04-data-model.md) |
| Auth and sessions | `lib/auth/*`, `app/api/auth/*`, [02](02-identity.md) |
| AI features | `lib/ai/*`, `app/actions/ai.ts`, `app/api/projects/chat/route.ts`, [11](11-ai-and-chat.md) |
| Integrations / jobs | `lib/integrations/*`, `lib/webhooks/*`, `lib/automations/*`, `worker.js`, [10](10-notifications-and-jobs.md), [12](12-integrations-and-automations.md) |
| UI styling | `components/ui/*`, `.claude/skills/design-system/SKILL.md`, [09](09-search-navigation-ui.md) |
| Deployment | [`docs/docker.md`](../docker.md), [`docs/runbook.md`](../runbook.md), [`docs/env.md`](../env.md) |
