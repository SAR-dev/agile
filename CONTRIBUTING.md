# Contributing

Thanks for helping. This page covers getting the app running, the checks we
expect before a pull request, and how we name branches, commits and docs.

## Setup

This project uses pnpm (`pnpm@10.28.0`, pinned in `package.json`) and Node 22
with Corepack enabled.

```bash
pnpm install
bash scripts/dev-up.sh
pnpm migrate
pnpm seed
pnpm dev
```

The app runs at http://localhost:4000. The component review page is
`/showcase`.

## Adding a showcase playground

`/showcase` is public, so a playground uses demo data only and its controls
only change what the preview renders (never real workspace data, never a
server call). To add one for a component:

1. In `app/showcase/playground-demos.tsx`, describe the props with
   `defineControls<Props>({ controls, defaults, render })` from
   `app/showcase/playground.tsx`. Literal unions become `select` controls
   (TypeScript rejects an option the component does not accept), `boolean`,
   `string` and `number` props become switch, text and number controls.
2. Add `entry(title, definition)` to the function for the gallery it belongs to
   (`buttonPlaygrounds`, `fieldPlaygrounds`, `statusPlaygrounds`,
   `feedbackPlaygrounds`, `compositePlaygrounds`, `issueCardPlaygrounds`,
   `overlayPlaygrounds`). It is mounted under that gallery in
   `showcase-client.tsx`; add a new exported group and a `dynamic()` line there
   only for a new gallery. Pass `{ group }` to `entry` when the section does not
   belong to Foundations.
   Props that are arrays or objects are not editable: expose a count (`steps`),
   a named preset (`title: "short" | "long"`) or a boolean that shows or hides
   a part, built from demo data. An overlay (Dialog, Sheet, Popover, Select)
   takes an `open` boolean and writes it back with the second argument of
   `render`, `set({ open: next })`, so closing it from inside flips the switch;
   pass `{ extraVariants: [{ open: true }] }` to `entry` so the contract test
   renders its content, and use `keepOpenForControls` on a non-modal overlay's
   `onInteractOutside` so the switch can close it.
3. Put the title and any sample text under `showcase.playground` in both
   `messages/en.json` and `messages/ja.json`. Control labels and option values
   are prop identifiers and stay untranslated.
4. The contract test in `tests/components/playground.test.tsx` renders every
   entry's defaults and every declared option automatically; bump the expected
   entry count there. Then run `pnpm biome check --write .`, `pnpm tsc --noEmit`
   and the tests.

## Before you open a PR

Run the same checks CI runs:

```bash
pnpm biome check --write .
pnpm exec next typegen
pnpm tsc --noEmit
pnpm test
pnpm build
pnpm e2e   # with the dev stack running and seeded
```

`pnpm test` needs the local `app_test` database. `pnpm e2e` needs a running
app on `localhost:4000`, seeded data and Mailpit (override its URL with
`MAILPIT_URL`); CI starts all of these itself.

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
feat(issues): add create issue dialog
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
