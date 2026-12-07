# Project: lightweight Jira + wiki (invitation-only, self-hosted)

Plan: `docs/project-plan.md` is the source of truth. The current phase and its tasks are in `docs/phase.md`.
Read the plan section named in the task before writing code. If code and plan disagree, stop and ask.

## Stack

Next.js (App Router) + TypeScript (strict), PostgreSQL 16 + pgvector, Drizzle ORM, Tailwind + shadcn/ui,
TipTap editor, dnd-kit, Zod, pg-boss (jobs), RustFS (S3 files), Nodemailer (SMTP), Biome, Vitest, Playwright.

## Commands

- `pnpm biome ci .` lint + format check (use `pnpm biome check --write .` to fix)
- `pnpm tsc --noEmit` typecheck
- `pnpm vitest run` unit + integration tests (needs the test database)
- `pnpm playwright test` end-to-end tests
- `pnpm drizzle-kit generate` create a migration (review it, never edit one that was applied)
- `docker compose up -d` start Postgres, RustFS, Mailpit for development

A task is finished only when biome, tsc and the relevant tests all pass.

## Golden rules

1. Invitation only. There is no public signup route. A user is created only by accepting an invite
   (or the bootstrap CLI). Name is required at registration; the invited email cannot be changed.
2. Every query is scoped by workspace. Authorize with `can()` from `lib/permissions`. Never trust ids from the client.
3. Validate all input with Zod at the boundary (server actions, route handlers, env).
4. Light theme only. No `dark:` classes. Use design tokens, never raw hex colors in components.
5. Rich text, uploads, and AI output are untrusted: sanitize, check type and size, validate structure.
6. Secrets only come from environment variables. Never log codes, tokens, or secrets.
7. Migrations are reviewed by a human before they are applied anywhere except the local dev database.
8. AI features only suggest. Nothing the model produces is saved without a user action.
9. Work on the dev database only. Production credentials never enter this session.
10. Ask before: adding a dependency, deleting data, destructive shell commands, changing the schema design.

## Project skills (in `.claude/skills/`)

`project-conventions`, `testing`, `deploy-selfhost`, `db-schema-drizzle`, `auth-and-sessions`, `permissions`, `sprints-and-ranking`, `design-system`.
Use `design-system` (Warm Paper tokens, components, patterns) for every UI change, with `frontend-design` for new screens.

## Where to look in docs/project-plan.md

Access model and AI design: section 4 | Database: section 5 | Phases: section 6 | Design tokens: `design-system` skill (supersedes section 7 colors)
Security checklist: section 8 | Hosting: section 9 | AI-assisted workflow: section 13

## Tools

- Library docs: use Context7 for Next.js, Drizzle, shadcn/ui, TipTap, Zod and other library APIs instead of relying on memory.
- Use graphify for any structural question about the codebase ("where is X defined", "what calls Y", how two
  parts connect, what a change affects). Query the graph before opening many files: `graphify query "..."`,
  `graphify path "A" "B"`, `graphify explain "X"`, `graphify affected "X"`, and read `graphify-out/GRAPH_REPORT.md`
  for the community overview.
- Keep the graph current: after any structural change (adding, renaming or deleting files/modules, refactors)
  run `graphify update .` (fast, no LLM). Use `graphify . --force` after deleting files.
  `graphify-out/` is a local, regenerable artifact (gitignored and biome-ignored); it is not committed.
- If Serena is available, prefer symbol-level search and edits over reading whole files.

## Working loop

Plan the change in a few lines and wait for approval for anything large, then build in small tasks,
one commit each (conventional commits: `feat(issues): ...`). After each task run biome, tsc and tests,
then review your own diff against the golden rules (workspace scope, `can()`, validation, tests).
When you make the same mistake twice, propose an update to the matching skill.
