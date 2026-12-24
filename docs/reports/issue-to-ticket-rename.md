# Global rename: Issue → Ticket

**Status:** Plan, not implemented. **Branch/phase:** `develop` (development phase). **Policy:** destructive changes are acceptable; **no data backfill** is required.

## Goal and principles

Rename the domain concept **issue** to **ticket** everywhere in the product: database objects, code identifiers, routes, API shapes, UI copy, i18n catalogs, tests, fixtures, docs and the knowledge graph. After this change, a user sees **Tickets**, a ticket has a **Ticket key** (`DEMO-12`), and no user-facing "issue" terminology remains.

**What does NOT change:**
- Project keys (`DEMO`, `ENG`, `ACME`, …) and the key format `<PROJECT>-<NUMBER>`. `issueKey` becomes `ticketKey` as an identifier, but `DEMO-12` stays `DEMO-12` — only the word changes, not the numbering scheme or the `projectKeySchema` regex (`^[A-Z][A-Z0-9]{1,9}$`).
- Issue **types** (`Task`, `Bug`, `Story`, `Epic`), their `parentRule` matrix, priorities, statuses, sprints, triage, and the feedback board's "bug/feature" vocabulary. These are separate concepts, not spellings of "issue".
- Event payload keys are renamed along with the rest (no compatibility shims — destructive, no backfill).

## Scope inventory (measured on `develop`, 39 migrations)

| Area | Measured scope |
|---|---|
| Filenames / directories containing `issue` | **98** files under `app/`, `components/`, `lib/`, `db/`, `tests/`, `e2e/`, `scripts/` |
| Files mentioning `issue` in source | **823** files (`lib` 201, `tests` 192, `components` 182, `app` 124, `db` 67, `e2e` 51, `scripts` 4, `messages` 2) |
| i18n keys or values containing `issue` | **899** in `messages/en.json`, **742** in `messages/ja.json` (exact key + ICU parity enforced by `scripts/check-i18n.ts`) |
| DB tables | **15**: `issues`, `issue_labels`, `issue_links`, `issue_watchers`, `issue_events`, `issue_checklist_items`, `issue_field_values`, `issue_templates`, `issue_types`, `issue_dev_links`, `issue_due_alerts`, `sprint_issue_history`, `page_issue_refs`, plus FK/target columns named `issue_id` across `comments`, `attachments`, `worklogs`, `saved_filters`, `notifications`, `meetings`, `meeting_action_items`, `todos`, `work_plan_items`, etc. |
| DB enums | **5** with `issue` in name or values: `issue_priority`, `issue_event_type`, `work_plan_source`, `mention_source`, `todo_source_type` (the last three have the value `'issue'`) |
| HTTP routes | App pages `/w/[ws]/issues`, `/w/[ws]/p/[key]/issues`, `/w/[ws]/issues/[KEY-N]`; API `/api/v1/workspaces/[ws]/issues`, `/api/v1/workspaces/[ws]/issues/[issueKey]`, `/api/v1/workspaces/[ws]/projects/[key]/issues`; mock API `/api/mock/workspaces/demo/issues`, `/issue/ENG-42`, `/projects/ENG/issue-templates`, `/issue/ENG-42/{worklogs,attachments,watchers}` |
| Services & helpers | `lib/issues/*` (the largest module), `lib/utils.ts` (`formatIssueKey`, `parseIssueKey`), `lib/permissions/can.ts` (`Action` union with 10 `issue:*` actions), `lib/search/*`, `lib/notifications/*`, `lib/automations/*`, `lib/api/*`, `lib/mock/*` |
| Tests & tooling | `tests/issues/*`, 192 test files overall, `e2e/*` (51 files incl. `tests/screenshots-routes.test.ts`, `scripts/screenshots.ts`, `e2e/global-setup.ts` demo-profile guard for `LK/ALT/FOM/KIKU`), `tests/factories/issues.ts`, `tests/i18n/*`, `tests/mock-api.test.ts`, `tests/mock-route.test.ts` |
| Docs | `docs/*.md` + `docs/ja/*.md` + `docs/reports/*.md` + `CLAUDE.md` + `AGENTS.md` + `.claude/skills/**` + PR templates + `README.md` (mock endpoint example list asserted by tests) + graphify graph |

## Naming map

| Old | New | Notes |
|---|---|---|
| `issues` table | `tickets` | plus all FK columns `issue_id` → `ticket_id`, `issue_ids` → `ticket_ids`, `parent_issue_id` etc. |
| `issue_labels`, `issue_links`, `issue_watchers`, `issue_events`, `issue_checklist_items`, `issue_field_values`, `issue_templates`, `issue_types`, `issue_dev_links`, `issue_due_alerts` | `ticket_labels`, `ticket_links`, `ticket_watchers`, `ticket_events`, `ticket_checklist_items`, `ticket_field_values`, `ticket_templates`, `ticket_types`, `ticket_dev_links`, `ticket_due_alerts` | Drizzle `pgTable` names + schema exports |
| `sprint_issue_history`, `page_issue_refs` | `sprint_ticket_history`, `page_ticket_refs` | |
| `issue_priority`, `issue_event_type` | `ticket_priority`, `ticket_event_type` | enum type names |
| `'issue'` enum values in `work_plan_source`, `mention_source`, `todo_source_type` | `'ticket'` | `ALTER TYPE ... RENAME VALUE` (PostgreSQL 10+) |
| `lib/issues/`, `components/issues/` | `lib/tickets/`, `components/tickets/` | directory moves |
| `/issues`, `/issues/[KEY-N]`, `/api/v1/.../issues` | `/tickets`, `/tickets/[KEY-N]`, `/api/v1/.../tickets` | include mock API paths + `README.md` list |
| `issueKey`, `formatIssueKey`, `parseIssueKey`, `issueKeySchema`, `IssueSummary`, `IssueRow`, `IssueHit`, `IssueType` | `ticketKey`, `formatTicketKey`, `parseTicketKey`, `ticketKeySchema`, `TicketSummary`, `TicketRow`, `TicketHit`, `TicketType` | TypeScript symbols, props, JSON keys, event payloads |
| `Action`: `issue:view`, `issue:create`, `issue:edit`, `issue:delete`, `issue:move`, `issue:comment`, `issue:overrideBlocked` | `ticket:*` (same 7) | `lib/permissions/can.ts` + `tests/permissions/*` + `.claude/skills/permissions/SKILL.md` + `docs/permission-tree.md` |
| `issueMatchSql`, `issueRankSql`, `issue_created` / `issue.status_changed` triggers | `ticketMatchSql`, `ticketRankSql`, `ticket.created` / `ticket.status_changed` | search, ranking, automation triggers |
| UI strings "Issue", "Issues", "Create issue", "Issue key", etc. | "Ticket", "Tickets", "Create ticket", "Ticket key", etc. | both `messages/en.json` and `messages/ja.json` (「課題」→「チケット」 etc.) |
| `tests/screenshots-routes.test.ts` / `scripts/screenshots.ts` | routes updated | route inventory test asserts every `page.tsx` path is captured or excluded |
| `docs/reports/security-audit.md`, `database-review.md`, `issue-wiki-management.md`, `open-items.md`, `permission-tree.md` | update terminology or mark historical | historical audit findings may keep old identifiers as "pre-rename" quotes with a note |

## Execution order

1. **Decide the DB strategy (pick one; no backfill needed):**
   - **Preferred — fresh baseline (matches the v1.0.0 squash precedent in `docs/decisions.md`):** delete all 39 migration files and regenerate a clean baseline (`0000_extensions`, generated `0001_initial_schema` from renamed `db/schema/*`, `0002_custom_objects` with the hand-written triggers/CHECKs/search columns translated to `ticket*`, `0003_builtin_templates`, ...), update `db/migrations/meta/_journal.json`, `0037`→renamed trigger functions, `0038`→theme, and `db/handwritten-migrations.json`. Drop and recreate the dev database, then `pnpm migrate && pnpm seed`. Zero `ALTER TABLE RENAME` risk, no orphaned old names.
   - **Alternative — destructive migration `0039_issue_to_ticket.sql`:** `ALTER TABLE`/`RENAME COLUMN`/`ALTER TYPE ... RENAME VALUE` in one migration, plus regenerate the Drizzle snapshot. Faster to review as a diff, but leaves historical migrations referring to `issue*` and requires careful ordering of trigger/function/function-body updates.
2. **Rename schema & enums** (`db/schema/*`), then regenerate a Drizzle snapshot and verify `node scripts/check-migrations.mjs` and `pnpm drizzle-kit generate` report no drift.
3. **Mechanical codemod across `app/`, `components/`, `lib/`, `tests/`, `e2e/`, `scripts/`:**
   - Directory and file renames from the map (98 paths).
   - Identifier replacement, case-aware: `issue` → `ticket`, `Issue` → `Ticket`, `ISSUE` → `TICKET` in symbols, strings, route literals, SQL identifiers and JSON keys.
   - Preserve `<PROJECT>-<NUMBER>` keys and project key constants (`DEMO`, `ENG`, `ACME`); `KEY-N` dynamic segment name can become `TICKET-N` (update `tests/screenshots-routes.test.ts` `SEGMENTS` accordingly).
   - Update `db/seed.ts`, `tests/factories/issues.ts` → `tickets.ts`, `e2e/db-guard`/`global-setup` if needed.
4. **i18n catalogs:** transform `messages/en.json` and `messages/ja.json` keys and values (en "issue(s)" → "ticket(s)", ja 「課題」→「チケット」 in product copy; keep technical identifiers in sync with code). Run `npx tsx scripts/check-i18n.ts` — it enforces exact en/ja key and ICU placeholder parity plus no hardcoded JSX text in `i18n/migrated.json` directories.
5. **Mock API & docs (per `AGENTS.md` "Keep it in step with routes and features"):** update `lib/mock/types.ts`, `lib/mock/data/*`, `lib/mock/api.ts`, `app/api/mock/[...path]/route.ts` path cases + doc comment, `README.md` endpoint example list, `tests/mock-api.test.ts`, `tests/mock-route.test.ts`. Update `docs/*`, `docs/ja/*`, `CLAUDE.md`, `AGENTS.md`, `.claude/skills/**`, PR templates, and `graphify-out/` (run `graphify . --force`).
6. **Clean up leftovers:** `grep -rni '\bissues?\b\|課題' app components lib db tests e2e scripts messages docs` should return zero product-meaning hits (only historical audit quotes or intentional non-product words).

## Special cases and pitfalls

- **i18n hardcoded-string guard:** `app`, `components/*`, `lib` are in `i18n/migrated.json`; every visible label must come from `t()` with catalog keys present in both languages, and ICU placeholders must match exactly.
- **Route/screenshot inventory:** `tests/screenshots-routes.test.ts` derives routes from `page.tsx` files and asserts `scripts/screenshots.ts` `ROUTES` or `EXCLUDED` contains each; renaming routes requires updating both.
- **Permission tests & skills:** `.claude/skills/permissions/SKILL.md` and `docs/permission-tree.md` list all `issue:*` actions; `tests/permissions/*` assert the matrix — rename together.
- **Automation triggers and webhook payloads:** `issue.created`, `issue.status_changed`, `issue.assigned`, `issue.field_changed`, `issue.linked`, `due_date_approaching` and DB check constraints on `automation_rules.trigger` / `automation_runs.trigger` must be renamed consistently with their event emitters (`lib/automations/triggers.ts`).
- **Search indexes & SQL functions:** GIN/trigram indexes (`issues_title_trgm_idx`, `issues_description_trgm_idx`, `issues_search_idx`), `search_vector` trigger, `issues_validate_parent`, rank/order helpers, and `db/handwritten-migrations.json` must all use `ticket*` names.
- **Foreign keys & cascades:** `ON DELETE SET NULL`/`CASCADE` behavior stays identical; only names change. No backfill means existing dev data is discarded with the database reset, so seed data must produce consistent `ticket*` rows.
- **Graphify graph:** `graphify-out/` is gitignored but used by `/graphify query`; after the rename, rebuild with `graphify . --force` so node IDs (`lib_issues_*` → `lib_tickets_*`) and community labels match the new tree.
- **Production compatibility:** none required in this development phase — no aliases, no dual-write, no API version compat.

## Verification checklist

1. `pnpm drizzle-kit generate` → "No schema changes"; `node scripts/check-migrations.mjs` → clean.
2. Fresh dev DB: `pnpm migrate && pnpm seed` → no errors, demo workspace seeded with tickets.
3. `npx biome check .`, `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`, `npx tsx scripts/check-i18n.ts`, `npx tsx scripts/check-doc-translations.ts`, `node scripts/check-health.mjs`.
4. Full `pnpm test` (325 files / 2490 tests on `develop` before rename) against throwaway Postgres — including `tests/mock-api.test.ts`, `tests/mock-route.test.ts`, `tests/screenshots-routes.test.ts`, `tests/i18n/*`.
5. Full `pnpm e2e` against the production build + seeded DB, with the verified local env (`AI_ALLOW_PRIVATE_NETWORK=1`, `LINK_EMBED_ALLOW_PRIVATE_NETWORK=1`, `ALLOW_MOCK_API=1`, `TRUST_PROXY=0`, `VIRUS_SCAN_ENABLED=1`).
6. Final grep audit for `issue`/`課題` in product code and catalogs returns no unintended leftovers.
