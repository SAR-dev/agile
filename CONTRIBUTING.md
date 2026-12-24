# Contributing

Thanks for helping. This page covers getting the app running, the checks we
expect before a pull request, and how we name branches, commits and docs.

## Setup

This project uses pnpm (`pnpm@10.28.0`, pinned in `package.json`) and Node 22
with Corepack enabled.

```bash
pnpm install
bash scripts/stack.sh dev up
pnpm migrate
pnpm seed
pnpm dev
```

The app runs at http://localhost:4000. The component review page is
`/showcase`.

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

## Before you open a PR

Run the same checks CI runs:

```bash
pnpm biome check --write .
pnpm exec next typegen
pnpm tsc --noEmit
node scripts/check-health.mjs
pnpm test
pnpm build
pnpm e2e   # production build + worker + seeded app_e2e database
```

`pnpm test` needs the local `app_test` database. `pnpm e2e` runs the full
Playwright suite against the production build on `localhost:4000` (never
`next dev`), a seeded `app_e2e` database, Mailpit and the worker, with the same
`AUTH_SECRET`/`TOTP_ENC_KEY` in the server and the helpers. The testing skill
has the exact environment recipe; CI does not run the e2e suite.

Follow the repository skills in `.claude/skills/`. Use
`project-conventions` for structure, validation, errors and commits,
`design-system` for every UI change, and `permissions`, `auth-and-sessions`
and `testing` when touching auth, authorization, admin controls or tests.
Auth and admin changes need manual security review. UI changes should be
reviewed on `/showcase`.

## Branches and commits

Use short, task-scoped branches (for example `feat/admin-controls` or
`fix/admin-2fa`) and conventional commit messages:

```
feat(tickets): add create ticket dialog
fix(auth): reject expired invite
chore(deps): pin TipTap extensions
test(sprints): cover completion rollover
```

Keep one task per commit. Do not commit secrets, `.env*` files or generated
build output.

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

## Documentation map

- `README.md` — quick start and CI/release overview
- `CONTRIBUTING.md` — this file
- `docs/architecture.md` — how the app works (source of truth for the current design)
- `docs/user-guide.md` — end-user workflows, including admin surfaces and installing the app
- `docs/glossary.md` — plain-language definitions of terms
- `docs/decisions.md` — why the app is built this way
- `docs/runbook.md` — deployment, backup, restore, rollback, admin bootstrap
- `docs/env.md` — app and operational environment variables
- `docs/ui-checklist.md` — manual visual review checklist
- `.claude/skills/*/SKILL.md` — project rules for agents

`AGENTS.md` and `CLAUDE.md` are agent instructions and stay at the repository
root.
