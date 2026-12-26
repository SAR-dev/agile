---

name: testing
description: How to write and run tests for the lightweight Jira + wiki project (Vitest with a real Postgres test database, Playwright end-to-end, Mailpit for email). Use this skill whenever you add or change behaviour, fix a bug, write a server action, migration, permission check, auth flow, sprint logic, or when asked to verify, test, or finish a task, even if the user does not mention tests.
---

# Testing

Tests are what let AI-written code be trusted. A task is not done until its tests exist and pass. Test behaviour that matters (rules, permissions, transactions), not framework glue.

## Layers

| Layer       | Tool                   | What it covers                                                                        |
| ----------- | ---------------------- | ------------------------------------------------------------------------------------- |
| Unit        | Vitest                 | Pure functions: rank calculation, key formatting, Zod schemas, filter parsing         |
| Integration | Vitest + real Postgres | Server actions and `lib/` functions against the real schema, triggers and constraints |
| End to end  | Playwright             | Critical user flows through the browser                                               |

Do not mock the database. A mocked database cannot catch a missing workspace filter, a trigger, or a constraint. Use real local services (Mailpit for SMTP, RustFS for files).

## Test database

- Use a separate database `app_test` on the dev Postgres container. Never point tests at the dev data database.
- Global setup runs migrations once. Each test file starts a transaction or truncates the tables it uses; keep tests independent and order-free.
- Create data with factories in `tests/factories` (`createUser`, `createWorkspace({ ownerId })`, `createProject`, `createTicket`, `createSprint`). Factories use random emails like `user-<random>@example.test`; never use real addresses.

## Authorization test pattern (required for every action that reads or writes data)

For each server action or route handler, test at least:

1. Unauthenticated caller is rejected.
2. A user from a different workspace gets "not found" (not "forbidden"), and nothing changes.
3. A normal member can or cannot perform it, exactly as the permissions matrix says.
4. An owner can perform it.
5. Invalid input returns field errors and writes nothing.

## Auth and email in tests

- Integration tests insert login codes directly through `tests/auth/helpers.ts`; only the Playwright login spec reads Mailpit's HTTP API (`/api/v1/messages`). Never expose codes through app code paths.
- Time-dependent rules (code expiry, invite expiry, rate limits) use an injectable clock (`now()` from `lib/time`), not `setTimeout`.

## Playwright

- Always run the e2e check against a production build: `pnpm build`, then `pnpm exec next start -p 4000` (stop any dev server first). A `next dev` server compiles routes on demand and makes the suite many times slower.
- When e2e runs as a check, run it end to end: the full suite, `pnpm e2e`, not a partial set of specs.
- While fixing failures, use the dev server and run only the failing tests (`pnpm exec playwright test e2e/<spec>.ts -g "<test name>"`). Re-run the full suite against the production build once the fixes are in.
- Provide a helper `loginAs(page, user)` that goes through the real email-code flow once and reuses stored session state.
- Prefer role and label selectors (`getByRole`, `getByLabel`); avoid CSS selectors.
- Critical flows to keep green: invite and register, login with 2FA (including admin 2FA bootstrap), create ticket, comment with mention, drag on board, complete sprint, publish wiki page, upload attachment, roles/wiki-space access, marketing page, admin controls.
- Screenshots and traces on failure only.
- Point e2e at the local services with `DATABASE_URL` (Postgres) and `MAILPIT_URL` (Mailpit HTTP API) when their published ports differ from the defaults.

## What to cover per area

| Area        | Must have tests for                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Auth        | Code expiry, single use, attempt limit, enumeration-safe response, TOTP and recovery codes, session revoke, invite accept rules |
| Permissions | Matrix cases above, cross-workspace access                                                                                      |
| Tickets      | Parent rules (epic, subtask), sequence numbers under concurrency, soft delete, activity events                                  |
| Comments    | One-level replies, mention diffing, delete rules                                                                                |
| Sprints     | One active per project, completion rollover, history rows, subtasks move with parent                                            |
| Ranking     | Insert between neighbours, rebalance when no gap                                                                                |
| Wiki        | Publish versions, conflict on stale base version, backlinks                                                                     |

## Commands

```
pnpm test                           # all unit and integration tests (needs app_test)
pnpm vitest run path/to/file.test.ts
pnpm e2e                            # the full e2e suite against the running production build
```

E2E requires the production build on `localhost:4000` (`pnpm build` then `pnpm exec next start -p 4000`), seeded data and Mailpit; `DATABASE_URL` and `MAILPIT_URL` can override defaults. Keep a separate seeded database (`app_e2e`, `pnpm seed:base`) so runs never touch dev data. The Playwright suite is local-only and is not part of CI.

### Local e2e environment (recreate it, do not guess)

A half-prepared stack produces dozens of failures that look like bugs. Run the server, the worker and the suite with the same values:

```bash
# once: a private database
createdb app_e2e && DATABASE_URL=postgres://postgres:dev@localhost:55432/app_e2e pnpm migrate
DATABASE_URL=postgres://postgres:dev@localhost:55432/app_e2e pnpm seed:base

# server AND worker AND helpers share these
export DATABASE_URL=postgres://postgres:dev@localhost:55432/app_e2e
export APP_URL=http://localhost:4000
export AUTH_SECRET=<32+ chars>          # helpers insert login codes hashed with it
export TOTP_ENC_KEY=<32+ chars>         # admin helper enrolls 2FA via the CLI with it
export VIRUS_SCAN_ENABLED=0             # unless ClamAV runs in the local stack
export SMTP_HOST=localhost SMTP_PORT=11025
export RUSTFS_ACCESS_KEY=<local RustFS creds> RUSTFS_SECRET_KEY=<local RustFS creds>
export RUSTFS_ENDPOINT=http://localhost:9000 RUSTFS_PUBLIC_ENDPOINT=http://localhost:9000

pnpm build
pnpm exec next start -p 4000 &
node worker.js &                      # email, digest and video jobs
pnpm e2e
```

- **Server and helpers must agree on secrets.** A production server that reads different `AUTH_SECRET`/`TOTP_ENC_KEY` values than the helper process cannot verify its codes or decrypt its 2FA secret (`2FA failed: Request could not be completed`).
- **Run the worker.** Without it, mention and digest emails never reach Mailpit.
- **Uploads need working storage and scanning.** With ClamAV absent, `VIRUS_SCAN_ENABLED=0`; the RustFS credentials must match the running container.
- The production secret guard refuses the published dev RustFS credentials. For a local run against the dev container, set `NEXT_PHASE=phase-production-build` on that server only (never on a real deployment), or run RustFS with non-default credentials.
- `pnpm import:build` and `pnpm video:build` before the run, or the import and video specs fail.

### Keep the suite in step with the UI

E2E is not in CI, so nothing fails when the UI drifts. When a change alters visible text, roles, counts, control placement (a pill becoming a select, a button moving into a menu) or empty states, update the matching spec in the same change. A stale spec is a bug in the change, not a known flake.

## Reporting

When finishing a task, say which tests you added, and paste the final result lines of biome, tsc and the test run. If a test is flaky, fix the cause (usually time or shared data); do not add retries.

## Do not

- Skip or `.only` a test to get a green run.
- Share mutable data between tests.
- Call real external services from tests.
