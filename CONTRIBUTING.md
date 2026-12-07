# Contributing

## Setup

This project uses **pnpm** (`pnpm@10.28.0`, pinned in `package.json`) and Node with Corepack enabled.

```bash
pnpm install
pnpm dev
```

The app runs at http://localhost:3000. The component review page is `/showcase`.

## Before you open a PR

Run the same checks the project uses locally:

```bash
pnpm biome check --write .
pnpm tsc --noEmit
pnpm test
pnpm build
```

Follow the repository skills in `.claude/skills/` — especially `project-conventions` (structure, naming, validation, errors) and `design-system` (Warm Paper tokens, density, component patterns). UI changes should appear on `/showcase`.

## Branches and commits

Use short, task-scoped branches (for example `develop` or `phase-3-issues`) and conventional commit messages:

```
feat(issues): add create issue dialog
fix(auth): reject expired invite
chore(deps): pin TipTap extensions
test(sprints): cover completion rollover
```

Keep one task per commit. Do not commit secrets, `.env*` files, or generated build output.

## Where the plans live

- `README.md` — quick start
- `CONTRIBUTING.md` — this file
- `ui-components.md` — UI component inventory and build status
- `docs/project-plan.md` — source of truth for scope and phases
- `docs/pages-plan.md` — page-by-page inventory
- `docs/phase.md` — current phase and handover notes

`AGENTS.md` and `CLAUDE.md` are agent instructions and stay at the root.
