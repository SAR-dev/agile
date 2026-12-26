# Project: lightweight Jira + wiki (invitation-only, self-hosted)

Docs: `docs/architecture.md` describes how the app works; `docs/decisions.md` explains why; `docs/user-guide.md` documents end-user flows and `docs/runbook.md` operations.
Read the relevant doc before writing code. If code and docs disagree, update the docs in the same change.

## Stack

Next.js (App Router) + TypeScript (strict), PostgreSQL 16, Drizzle ORM, Tailwind + shadcn/ui,
TipTap editor, dnd-kit, Zod, pg-boss (jobs), RustFS (S3 files), Nodemailer (SMTP), Biome, Vitest, Playwright.

## Commands

- `pnpm biome ci .` lint + format check (use `pnpm biome check --write .` to fix)
- `pnpm tsc --noEmit` typecheck
- `pnpm vitest run` unit + integration tests (needs the test database)
- `pnpm e2e` end-to-end tests (needs a running, seeded dev stack; see `playwright.config.ts`)
- `pnpm drizzle-kit generate` create a migration (review it, never edit one that was applied)
- `bash scripts/stack.sh dev up` start Postgres, RustFS and Mailpit for development (`local` / `prod` run the other stacks; see `deploy-selfhost`)

A task is finished only when biome, tsc and the relevant tests all pass.

## Golden rules

1. Invitation only. There is no public signup route. A user is created only by accepting an invite
   (or the bootstrap CLI). Name is required at registration; the invited email cannot be changed.
2. Every tenant query is scoped by workspace. Authorize with `can()` from `lib/permissions`. Never trust ids from the client. Admin-only services (`lib/admin/`) are the explicit exception; they must still be gated by `isSystemAdmin(ctx)`.
3. Validate all input with Zod at the boundary (server actions, route handlers, env).
4. Warm Paper light and dark tokens. No `dark:` classes or `.dark` block. Use tokens (with both light and dark values), never raw hex colors in components.
5. Rich text and uploads are untrusted: sanitize, check type and size, validate structure.
6. Secrets only come from environment variables. Never log codes, tokens, or secrets.
7. Migrations are reviewed by a human before they are applied anywhere except the local dev database.
8. Work on the dev database only. Production credentials never enter this session.
9. Ask before: adding a dependency, deleting data, destructive shell commands, changing the schema design.
10. Every visible string goes through `next-intl` (`messages/en.json` and `messages/ja.json` change together); user content is never translated.

## Project skills (in `.claude/skills/`)

`project-conventions`, `testing`, `deploy-selfhost`, `db-schema-drizzle`, `auth-and-sessions`, `permissions`, `sprints-and-ranking`, `design-system`, `better-icons`, `code-health-fix`.
Use `better-icons` to find icons (search 200+ Iconify libraries via the `better-icons` CLI); implementation stays on `lucide-react` and design tokens.
Use `code-health-fix` only when the user asks to install or apply the standing code-health improvements (ratchet, import rules, `defineAction`, hooks, docs); it works on a branch and ends with a patch.
Use `design-system` (Warm Paper tokens, components, patterns) for every UI change, including the marketing page and `/admin/*` screens. Auth and admin changes also need `auth-and-sessions`, `permissions` and `testing`, plus manual security review.

## Documentation map

Runtime and request lifecycle, auth, permissions, data model, core flows: `docs/architecture.md`
Design tokens and component rules: `design-system` skill | End-user flows: `docs/user-guide.md`
Rationale and non-goals: `docs/decisions.md` | Deployment, backup, release and admin bootstrap: `docs/runbook.md`
Environment variables: `docs/env.md` | Languages and message catalogs: `docs/i18n.md` | Mock fixture endpoints: `README.md` | UI checklist: `docs/ui-checklist.md`
Admin surfaces: `/admin/*`, `lib/admin/`, `app/actions/admin.ts` | Announcements: `app/api/announcements/active`, `components/system/announcement-banner.tsx`
CI and releases: `.github/workflows/ci.yml` (one workflow: checks, then the release jobs on a published release), `scripts/release.sh`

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
one commit each (conventional commits: `feat(tickets): ...`). After each task run biome, tsc and tests,
then review your own diff against the golden rules (workspace scope, `can()`, validation, tests).
When you make the same mistake twice, propose an update to the matching skill.
