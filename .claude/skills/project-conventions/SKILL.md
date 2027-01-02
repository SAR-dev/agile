---

name: project-conventions
description: Coding conventions for the lightweight Jira + wiki project (Next.js App Router, TypeScript, Drizzle, Tailwind, shadcn/ui, Biome). Use this skill whenever you create or change any file in this repository, add a route, server action, component, database query, environment variable, or dependency, even for small edits, so structure, naming, validation, error handling and formatting stay consistent.
---

# Project conventions

Consistency matters more than cleverness here: one person will maintain this code with AI help, so every feature should look like the one before it. When unsure, copy the closest existing feature.

## Folder layout

```
app/            routes (auth, w/[workspace]/..., api)
components/ui/  shadcn/ui components (owned by the repo, tuned for density)
components/     feature components
lib/            auth, permissions, email, storage, search, env, utils
db/             schema (one file per domain), migrations, seed
worker.js       pg-boss job handlers (no jobs/ directory)
emails/         email templates
tests/          unit, integration and factories
e2e/            Playwright browser specs
docker/         Dockerfile, compose files (run via scripts/stack.sh)
```
Put business logic in `lib/` (plain functions that take a context and input). Server actions and route handlers stay thin: parse, authorize, call the function, return.
Dependencies point downwards: `app` → `components` → `lib` → `db`. `lib/` does not import `app/` or `components/` (enforced by Biome's `noRestrictedImports` overrides in `biome.json`).

## Naming

- Files and folders: `kebab-case`. React components: `PascalCase` exports. Variables and functions: `camelCase`.
- Database columns: `snake_case` in SQL, `camelCase` in Drizzle fields. Tables are plural (`tickets`).
- Ticket keys are always rendered as `KEY-number` (for example `ENG-42`); never build them by hand, use `formatTicketKey()`.

## Server actions vs route handlers

- **Server action:** a mutation triggered by a form or button in the UI.
- **Route handler:** streaming (SSE), file endpoints (presigned URLs, downloads), health check, and anything called by something other than our own UI.
- Every action and handler follows the same order: parse input with Zod, get the session, authorize with `can()`, do the work in a transaction if it writes more than one row, revalidate, return a typed result.
- Prefer `defineAction` from `app/actions/_define.ts` for new actions: it keeps that order in one place and gives unexpected failures the action name, user and workspace in the log.

```ts
type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };
```
Never throw raw errors to the client. Map expected failures (validation, forbidden, not found, conflict) to error codes; log unexpected ones with `pino` and return a generic message.

## Validation and env

- Zod schemas live next to the feature (`lib/tickets/schemas.ts`) and are shared by client forms and server code.
- App runtime configuration is parsed once in `lib/env.ts` with Zod. CLI scripts, the worker and e2e helpers read their own operational variables from `process.env`; see `docs/env.md`.

## UI rules

- Server Components by default; add `"use client"` only for interactivity.
- Light and dark through tokens: never write `dark:` classes or a `.dark` block. Add both `--light-*` and `--dark-*` values when adding a colour token; use token classes (`bg-background`, `text-muted-foreground`, `border`), not raw hex or arbitrary values.
- Compact density: 13px body text, 28-32px controls, 8px radius (Warm Paper). The `design-system` skill is the source of truth for tokens, sizes and components; copy sizes from existing components in `components/ui`.
- Use shadcn/ui components before creating new ones. Icons come from `lucide-react` at 16px.
- Do not use `localStorage` as the source of truth for application data. Server components own state; refresh with `router.refresh()` and keep local UI state in `useState`. Editor drafts and saved filters are the explicit exceptions (see `docs/architecture.md`).
- Wiki and ticket content is stored as TipTap JSON plus a plain-text twin column; never render stored HTML directly.

## TypeScript and Biome

- `strict` on. No `any` (use `unknown` and narrow). No non-null `!` unless a comment explains why it is safe.
- Run `pnpm biome check --write .` before committing. Do not add ESLint or Prettier.
- Keep files under about 300 lines and components under about 200; split by responsibility.

## Dates and ids

- Store timestamps as UTC `timestamptz`. Convert to the user's timezone only when displaying.
- Primary keys are `uuid`. Never use auto-increment ids or expose sequential ids.

## Errors and logging

- Use the shared `logger` (pino) with the request id. No `console.log` in committed code.
- `logger.error` and `logger.fatal` are sent to error reporting when `SENTRY_DSN` is set (`lib/jobs/error-reporting.mjs`). Use them for unexpected failures and `warn` for expected ones. Pass the error as `err`, and keep the log message a fixed string with no user data.
- Never log login codes, tokens, session ids, TOTP secrets, or full request bodies.

## Dependencies

Do not add a package without saying why in the commit message or to the user. Prefer what is already in the repo. Pin versions.

## Behavior reference upkeep

`docs/behavior-reference.md` is the source the AI assistant (and users) rely on for *why* something happens or is refused. Whenever a change alters user-visible behavior — permissions or roles, ticket/sprint/wiki/notification rules, visibility, error or conflict handling, automation effects — update the matching entry in the same change:

- Add or revise a `###` question entry that stands alone: condition, result, who is allowed or can override, and what to do next, where each applies.
- End the entry with an `**Also called:**` line, and name the implementing file(s) in a `<!-- source: … -->` comment.
- Verify every named source file exists and the rule matches the code (or a test) before finishing.

New behavior with no entry is incomplete work: add the section (Tickets, Sprints, Roles and permissions, Wiki, Notifications) rather than leaving the doc stale.

## Commits

Conventional commits, one task per commit: `feat(tickets): add create ticket action`, `fix(auth): reject expired invite`, `test(sprints): cover completion rollover`, `chore(deps): ...`.

## Do not

- Create a public signup page or route.
- Query a workspace-owned table without a workspace condition.
- Put secrets, real emails, or production URLs in code, tests, or fixtures.
- Disable a Biome rule or TypeScript check to make something pass; fix the cause or ask.
- Leave TODO comments without an ticket key or a note in `docs/decisions.md`.
