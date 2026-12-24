# Demo data: where it lives and how it is seeded

Working reference for changing the prepopulated demo data. The authoritative source is always
`db/seed.ts` + `db/seed-demo.ts`; this doc is a map so we know which file and which block to edit.
Not part of the public docs map yet — keep it in sync if the seed files change.

## The pipeline

```
pnpm migrate        ->  db/migrations/*.sql (schema only, no rows)
pnpm seed           ->  db/seed.ts  (profile: demo by default)
pnpm seed:base      ->  db/seed.ts  (profile: base)
pnpm demo:reset     ->  db/demo-reset.ts  (TRUNCATE public schema, then reseed demo)
```

- `db/seed.ts` exports `seed(profile: "base" | "demo" = "base")`. `seedDemo()` = `seedBase()` + `seedDemoData()`.
- The demo profile first **removes the base fixture rows** (the DEMO project tree, the DOCS space
  tree incl. "Demo template", the Weekly sync meeting tree, the base notification) and renames the
  workspace to `MASS`/`mass` and the four demo people to real display names
  (`cleanBaseFixtureForMass`); everything it inserts on top is idempotent.
- Idempotency: every row gets a **deterministic id** from `seedId(key)` (cyrb128 hash of
  `agile-demo:<key>`, shaped like a v4 UUID so `z.uuid()` accepts it) — see `db/seed-ids.ts`.
  Inserts use `.onConflictDoNothing()`. `ticketEvents` are the one exception: they have generated
  ids, so they are only written for tickets this run actually inserted (see `seedActivity`).
- Timestamps are relative to seed time (`daysAgo`, `dayString` in `db/seed.ts`), so boards always
  look alive. `SEED_NOW_ISO=<iso>` freezes the clock for reproducible screenshots.

## Demo mode (sign-in) vs demo data (rows)

They are separate concerns that only overlap in the fixed accounts:

- **Demo mode** = `DEMO_MODE=1` env. Login page offers three roles;
  `POST /api/auth/login-code` returns the six-digit code for the demo emails, skipping rate limits.
  `lib/auth/demo.ts` maps roles to the fixed seeded accounts:
  - `system-admin` -> `admin@example.test`
  - `project-admin` -> `owner@example.test`
  - `project-member` -> `member@example.test`
  (the seeded `viewer@example.test` is **not** a demo login account)
- **Demo data** = the seeded rows below. `demo:reset` requires `DEMO_MODE=1` *in its own env* and a
  demo-looking database (demo workspace or a demo user present, or no users at all).
- Reset: one transaction, `TRUNCATE TABLE <every public table> RESTART IDENTITY CASCADE`, then
  `seed("demo")`. Leaves pg-boss (own schema), the migration journal, and uploaded object-storage
  files untouched. Everyone is signed out.

## Fixed identities (`db/seed-ids.ts`)

UUIDs: owner `…0001`, member `…0002`, viewer `…0003`, admin `…0004`, workspace `…0010`, project
(DEMO) `…0020`, statuses `…00a0-2`, types `…00b0-4`, plus one id each for the base fixture rows
(sprints, comments, wiki page, meeting, …). Emails: `owner@/member@/viewer@/admin@example.test`.
Tests and e2e import these instead of hardcoding.

## Profile `base` — `seedBase()` in `db/seed.ts`

One workspace `demo` (`slug: demo`) and its minimal fixture. Tables touched:

| Table | Rows | Notes |
|---|---|---|
| `users` | 4 | the four fixed identities; admin has `system_role: "admin"` only (no membership) |
| `user_settings` | 4 | one per user |
| `workspaces` | 1 | `demo` |
| `memberships` | 3 | owner + member + viewer (admin deliberately has none) |
| `projects` | 1 | `DEMO`, `nextTicketNumber: 4` |
| `statuses` | 3 | todo / in_progress / done |
| `ticket_types` | 5 | epic, story, task, bug, subtask |
| `labels` | 2 | frontend (blue), backend (green) |
| `project_releases` | 1 | `v1.0 Launch` |
| `project_components` | 1 | `Onboarding` |
| `sprints` | 2 | `Demo Sprint 1` (planned), `Demo Sprint 0` (completed) |
| `tickets` | 3 | DEMO-1 epic -> DEMO-2 story -> DEMO-3 subtask |
| `ticket_labels` | 2 | |
| `sprint_ticket_history` | 2 | |
| `comments` | 2 | thread on DEMO-2 |
| `spaces` | 1 | `DOCS` |
| `space_members` | 1 | member = edit |
| `pages` | 1 | `Welcome` |
| `page_versions` | 1 | |
| `page_templates` | 1 | `Demo template` |
| `page_comments` | 1 | |
| `page_ticket_refs` | 1 | |
| `meetings` | 1 | `Weekly sync` (agenda = Welcome page) |
| `meeting_attendees` | 2 | |
| `meeting_action_items` | 1 | |
| `notifications` | 1 | assigned on DEMO-2 |

Also: `seedBase()` deletes e2e leftovers in project `DEMO` whose titles match
`(mention [0-9]{10,}|\be2e\b)` so repeated e2e runs don't accumulate.

## Profile `demo` additions — `db/seed-demo.ts` (`seedDemoData()`)

One workspace **MASS** (`slug: mass`) with four projects (48 tickets), one wiki space and one
weekly meeting. The per-project scenario details (titles, rich-doc blocks, comments, worklogs,
events) are specified in `docs/demo-scenarios/` — keep those docs and the seed in sync.

Built around three data shapes declared at the top of the file:

- **`DemoProject`** (`key`, `name`, `labels`, `releases`, `components`, `tickets: DemoTicket[]`) —
  one object per project; `seedProjectShell` inserts project/releases/components/labels,
  `seedProjectTickets` inserts tickets + ticket labels.
- **`DemoSprint`** (`name`, dates, `tickets[]` with `outcome`) — `seedSprintRows` runs before tickets
  (tickets reference their sprint), `seedSprintHistory` after.
- **`DemoTicket`** — all per-ticket fields, including `parentNumber` (epic tree),
  `sprintKey`, `releaseName`, `labels`, `description` (rich-doc), date offsets.

Helpers: `seedCommentThreads` (root + optional reply + emoji reaction), `seedChecklists`,
`seedWorklogs`, `seedCrossProjectLinks`, `seedActivity` (ticket events + notifications).

### Projects

**LK — "LifeKarte"** (`seedLifeKarte()`, 18 tickets, `LK-1…18`) — salon storefront & member CRM
(CloudSign onboarding, DGFT + 佐川代引き payments, A法人→B法人 entity moves).
- Labels: onboarding, payment, member, entity-change, notation, regression
- Releases: `v2.4 Onboarding` (active), `v2.5 Loyalty` (planned)
- Components: Storefront (lead owner), Payments (lead member)
- Sprints: `Contract flow` (completed), `Core fixes` (active), `Loyalty` (planned)
- All rich-text shapes live here: every panel kind, tables, task lists, linkEmbed (repro +
  expected on the bugs, carrier/COD tables on the payment stories)
- Intra-project ticket links: LK-7 relates LK-12, LK-14 relates LK-17

**ALT — "Altair / AltairPOS"** (`seedAltair()`, 10 tickets, `ALT-1…10`) — sales visibility for
corporate-parent salon chains (法人親コード sees all linked salons, 子コード its own).
- Labels: pos, sales, access, transition, notation, regression
- Release `AltairPOS 2.0` (active); components Sales sync (lead member), Access (lead owner)
- Sprints: `Sales visibility` (completed), `Access control` (active), `Transition and settings` (planned)

**FOM — "Fomalhaut"** (`seedFomalhaut()`, 12 tickets, `FOM-1…12`) — warehouse management: order
import from LifeKarte, picking, packing, receiving, stock.
- Labels: orders, picking, packing, stock, regression
- Release `Fomalhaut 3.0` (active); components Fulfillment (lead member), Stock (lead owner)
- Sprints: `Order import` (completed), `Picking and packing` (active), `Stock control` (planned)

**KIKU — "Kikuchat"** (`seedKikuchat()`, 8 tickets, `KIKU-1…8`) — the company's internal AI chat
agent (live internally, still in development; JA/EN quality, handbook grounding, guardrails).
- Labels: agent, knowledge-base, access, quality, ja-en
- Release `Kikuchat internal GA` (active); components Agent (lead owner), Knowledge base (lead member)
- Sprints: `Internal pilot` (completed), `Grounding and quality` (active), `Rollout polish` (planned)

**Cross-project links** (`seedCrossProjectLinks()`, after all four projects): ALT-7 relates LK-14,
ALT-5 relates FOM-7, FOM-6 relates LK-6. Inserted in canonical id order; they run last because a
link can only be inserted once both ends exist (projects seed LK → ALT → FOM → KIKU).

### Wiki

**`seedMassHandbook()`** — space `HANDBOOK` "MASS Handbook" (linked to project LK so it appears in
that project's Docs group). Space members: owner = admin, member = edit. 8 pages: root
`MASS handbook` + LifeKarte onboarding (CloudSign), Payments and COD, Legal entity transitions,
特定商取引法表記, AltairPOS guide, Fomalhaut warehouse runbook, Kikuchat status
(restricted: `inheritSpaceAccess: false` + `pagePermissions` view for owner and member).
Root page has **two versions** (v1 plain, v2 with heading + pageLink + tocMacro +
childPagesMacro); every child page gets v1. Also: `stars` (owner starred root),
`pageBacklinks` (root -> Payments and COD, root -> Fomalhaut warehouse runbook), `pageComments`
(on Payments and COD), `pageTicketRefs` (root -> LK-5, onboarding page -> LK-14). No page
templates — the base "Demo template" is removed with the DOCS space.

### Meetings

**`seedMassWeekly()`** — "MASS weekly", agenda page = `MASS handbook` (root), 2 attendees
(owner, member), 2 ranked action items (COD settlement drift; child-code access fix).

### Activity

**`seedActivity()`** — 12 `ticketEvents` (status changes, assignee/priority field changes, one
worklog; only for tickets this run inserted, generated ids) + 12 `notifications`
(assigned / mentioned / commented, three per project).

## Tables the demo data does NOT touch

Everything else in `db/schema/`: identity (invites, sessions, login codes, rate limits, 2FA),
`api` (tokens, webhooks, integrations, automations — 10 tables), `attachments` (files), `todos`,
**`day-plan`** (the DayPlan plan/task/report tables added on develop are not seeded), `announcements`,
`ai`, admin tables. And outside Postgres: pg-boss jobs, uploaded files in RustFS.

## Constraints to respect when editing the seed

1. **Rich text must validate.** Seeded descriptions are user content; a test checks every stored
   document against `lib/editor/validate-content.ts`. Use the builders at the top of
   `db/seed-demo.ts` (`richDoc`, `panel`, `table`, `taskList`, `linkEmbed`, …), never raw HTML.
2. **Idempotency matters.** Keep using `seedId("<stable key>")` + `onConflictDoNothing`. Renaming a
   seed key changes the row's id (safe on a fresh DB, orphaning children on an existing one —
   in that case `pnpm demo:reset` is the clean path).
3. **Insertion order.** Per project: shell -> sprint rows -> tickets -> sprint history -> comments/
   checklists/worklogs/links/watchers -> activity. Wiki/meetings last. Two rules inside a project:
   epics must appear **before their children** in the single multi-row `tickets` insert (the
   `tickets_validate_parent()` trigger fires per row), and **cross-project links run last** in
   `seedCrossProjectLinks()` — a link can only be inserted once both ends exist (projects seed
   LK → ALT → FOM → KIKU).
4. **e2e uses the base profile.** The e2e setup refuses a demo-profile database; use
   `pnpm seed:base` before `pnpm e2e`. Tests asserting exact row counts also pass `base`.
5. **Never seed production.** The seed scripts are host-side only and deliberately not shipped in
   the app image (docs/docker.md A3/A6).

## Do not confuse with

- `app/showcase/demo-ticket-data.ts` and `app/showcase/gantt-model.ts` (`INITIAL_ROWS`) — static
  landing/showcase demo data compiled into the bundle, **not** in the database.
- The marketing page never reads the seeded database; it renders these static fixtures.

## Changing the data — workflow

1. Edit the `DemoProject`/`DemoSprint`/ticket objects (or wiki/meeting sections) in `db/seed-demo.ts`.
2. If the dev DB already has demo rows: `DEMO_MODE=1 pnpm demo:reset` (truncate + reseed). On a
   clean dev DB, `pnpm seed` suffices; for e2e, `pnpm seed:base`.
3. Run `pnpm vitest run` (seed-profile validation, demo-reset tests) — and e2e if you touched
   base-profile rows the specs assert on.
4. If anything here is stale, update this doc in the same change.
