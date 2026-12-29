# Contributing to Agile

Thanks for helping. This guide takes you from a fresh clone to a merged pull
request.

[Setup](#setup) · [Workflow](#workflow) · [Standards](#coding-standards) · [Testing](#testing) · [Pull requests](#pull-requests) · [Documentation](#writing-and-updating-documentation)

## Setup

You need Node 22, pnpm 10.28.0 (pinned in `package.json`, enabled with
`corepack enable`) and Docker.

```bash
git clone https://github.com/SAR-dev/agile.git
cd agile
git checkout develop
bash scripts/stack.sh dev up      # Postgres, RustFS and Mailpit; creates .env
pnpm install
pnpm migrate && pnpm seed
pnpm dev                          # http://localhost:4000
```

Sign in as `owner@example.test` and read the code in Mailpit at
http://localhost:11125. The component review page is `/showcase`.

Background jobs such as digest emails need the worker. Run `pnpm worker` in a
second terminal when you work on them.

## Workflow

1. Branch from `develop` with a short, task-scoped name, for example
   `feat/admin-controls` or `fix/admin-2fa`.
2. Make the change, with its tests and documentation.
3. Run the [checks](#testing).
4. Open a pull request into `develop`.

Use [Conventional Commits](https://www.conventionalcommits.org/), one task per
commit:

```
feat(tickets): add create ticket dialog
fix(auth): reject expired invite
chore(deps): pin TipTap extensions
test(sprints): cover completion rollover
```

Never commit secrets, `.env*` files or generated build output.

## Coding standards

The full rules are in [`.claude/skills/`](.claude/skills/). They apply to
people as well as agents.

| When you are changing | Read |
| --- | --- |
| Anything | [`project-conventions`](.claude/skills/project-conventions/SKILL.md) |
| UI | [`design-system`](.claude/skills/design-system/SKILL.md) |
| Sign-in or sessions | [`auth-and-sessions`](.claude/skills/auth-and-sessions/SKILL.md) |
| Access rules or admin controls | [`permissions`](.claude/skills/permissions/SKILL.md) |
| Database schema | [`db-schema-drizzle`](.claude/skills/db-schema-drizzle/SKILL.md) |
| Tests | [`testing`](.claude/skills/testing/SKILL.md) |

The rules that matter most:

- **Layering.** Dependencies point one way: `app` → `components` → `lib` → `db`.
  Business logic goes in `lib/`; actions and route handlers stay thin.
- **Security.** Validate input with Zod, authorize with `can()`, and scope every
  tenant query by workspace.
- **Translations.** Visible strings go through `next-intl`. Change
  `messages/en.json` and `messages/ja.json` together.
- **Design tokens.** No raw hex colours and no `dark:` classes.
- **Migrations.** Generate them with `pnpm drizzle-kit generate`, do not edit
  generated files, and have a person review them.
- **Mock API.** When a route, shape or enum changes, check whether the mock
  fixtures need the same change. See [`AGENTS.md`](AGENTS.md).

## Testing

Behaviour changes need tests. Vitest runs against a real Postgres database, so
do not mock it. Create that database once:

```bash
bash scripts/stack.sh dev exec postgres createdb -U postgres app_test
```

Then, before opening a pull request:

```bash
pnpm biome check --write .
pnpm exec next typegen
pnpm tsc --noEmit
node scripts/check-migrations.mjs
node scripts/check-health.mjs
pnpm test --coverage
pnpm build
```

`check-health.mjs` fails when code-health debt grows: files over 500 lines,
`console.log` or `console.debug` calls, raw hex colours and `any` types. CI
also enforces the coverage thresholds in `vitest.config.mts`.

`pnpm test` and `pnpm e2e` refresh the test results in `README.md`. Check that
diff before committing: a suite with no local results shows as "No results".

### End-to-end tests

CI does not run Playwright, so run `pnpm e2e` yourself when a user flow or
visible UI changes, and update the affected specs in the same change.

The suite needs a production build on `localhost:4000` (not `next dev`), the
worker, Mailpit and a separate `app_e2e` database seeded with
`pnpm seed:base`. The server, worker and tests must share the same environment
values. Follow the recipe in the
[testing skill](.claude/skills/testing/SKILL.md#local-e2e-environment-recreate-it-do-not-guess).

## Pull requests

Fill in the [pull request template](.github/pull_request_template.md). Before
requesting review, make sure that:

- the checks above pass
- the description says what changed and why
- documentation matches the code
- UI changes were reviewed on `/showcase`
- auth, permission or admin changes are flagged for manual security review

## Adding a component to the showcase

`/showcase` is public, so every demo uses demo data only and never calls the
server. The foundation components are shown as static variant galleries: no
controls, just every variant, size and state side by side.

1. In `app/showcase/variant-demos.tsx`, add the component to the gallery it
   belongs to (or a new exported `...Variants` section). Use `Row` for one
   component and `Cell` for one variant; the caption is the prop value
   (`invalid`, `disabled`, `size-8`), which is code and stays untranslated.
2. Add the component's name to `VARIANT_INDEX` (in page order) so it appears in
   the jump chips at the top; a `Row` labelled with that name becomes the
   anchor, and `tests/components/variant-index.test.tsx` fails if one is missing.
3. Render each meaningful variant once. Do not add the same component to
   another showcase file; extend the existing row instead.
4. Put sample text under `showcase.variants` in both `messages/en.json` and
   `messages/ja.json`.
5. Mount a new section in `app/showcase/showcase-client.tsx`, then run
   `pnpm biome check --write .`, `pnpm tsc --noEmit` and the tests.

## Writing and updating documentation

Documentation is part of the change. If code and docs disagree, update the
docs in the same commit.

- **Know your reader.** `docs/user-guide.md`, `README.md` and
  `docs/glossary.md` are for non-developers: use everyday words, explain any
  term the first time, and prefer short steps over paragraphs of detail.
  `docs/runbook.md` is for operators. `docs/architecture.md`,
  `docs/decisions.md` and this file are for developers.
- **Lead with the outcome.** Say what something is for before how it works,
  and put the most common task first.
- **Be exact about commands, paths and names.** Check them against the code
  or by running them; never document behaviour you have not verified.
- **Keep one source of truth.** Link to another document instead of copying
  its content. New terms go in `docs/glossary.md`.
- **Mark what is out of date.** Snapshots (such as the deployment state in
  `docs/env.md`) should say they are snapshots and when to re-check them.
- **Keep translations current.** Japanese copies live in `docs/ja/`. When you
  change an English source that has one, update the translation and run
  `pnpm docs:stamp`. The test suite fails on stale translations.

## Documentation map

- `README.md` — quick start and CI/release overview
- `CONTRIBUTING.md` — this file
- `docs/architecture.md` — how the app works (source of truth for the current design)
- `docs/user-guide.md` — end-user workflows, including admin surfaces and installing the app
- `docs/glossary.md` — plain-language definitions of terms
- `docs/behavior-reference.md` — app rules for users and the AI assistant; update it when behavior changes
- `docs/features.md` — what the app does, by area
- `docs/mock-api.md` — read-only mock fixture API
- `docs/i18n.md` — English and Japanese strings and translations
- `docs/decisions.md` — why the app is built this way
- `docs/runbook.md` — deployment, backup, restore, rollback, admin bootstrap
- `docs/env.md` — app and operational environment variables
- `docs/ui-checklist.md` — manual visual review checklist
- `.claude/skills/*/SKILL.md` — project rules for agents

`AGENTS.md` and `CLAUDE.md` are agent instructions and stay at the repository
root.
