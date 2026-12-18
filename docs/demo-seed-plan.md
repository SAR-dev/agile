# Demo seed: richer demo data with a separate e2e profile

Plan for extending `db/seed.ts`, December 18, 2026 (revised after checking the plan against the code). Status: proposed (awaiting implementation).

## 1. Goal

Give people exploring the stack (and demo instances) a realistic workspace - several
projects with tickets, ongoing sprints, activity and a real wiki - without changing the
data the e2e suite, the screenshot job and the reset test depend on today.

The two needs are different, so the seed gets **two profiles**:

- **`base`** - exactly today's seed. e2e, screenshots and `tests/demo/demo-reset.test.ts`
  keep using it, so no existing test has to change its assumptions.
- **`demo`** - `base` plus the richer content below. This is what `pnpm seed` creates by
  default from the CLI (a person running the stack wants the full workspace) and what
  `pnpm demo:reset` restores.

`demo` is strictly additive: it runs `seedBase()` first and then the extension, so
running `pnpm seed` on a database that was seeded with `base` upgrades it in place.

## 2. Wiring

Every caller of the seed today, and what it becomes:

| Entry point | Profile | Why |
| --- | --- | --- |
| `pnpm seed` (CLI) | `demo` | The normal local/docker experience; also what `docs/docker.md` A3 describes. |
| `pnpm seed:base` (new) | `base` | CI e2e jobs, local e2e runs. |
| `pnpm demo:reset` | `demo` | Restores a demo instance to its full demo state. |
| `resetDemo(profile = "demo")` in `db/demo-reset.ts` | param | It calls `seed()` internally today, so it needs the parameter for the test below. |
| `scripts/screenshots.ts` (`prepareFixtures`) | `base` | `tests/screenshots-routes.test.ts` pins one seeded value per dynamic route segment. |
| `tests/demo/demo-reset.test.ts` | `base` | Keeps its exact-count assertions (2 comments, 3 memberships, 4 users) valid: it calls `seed("base")` and `resetDemo("base")`. |
| `.github/workflows/ci.yml`, job `e2e` (step "Seed demo workspace") | `base` | `pnpm seed` becomes `pnpm seed:base`. |
| `.github/workflows/ci.yml`, Firefox weekly job (second "Seed demo workspace" step) | `base` | Same command, easy to miss: both jobs run `pnpm seed`. |

Implementation: `db/seed.ts` exports `seedBase()`, `seedDemo()` (= base + extension) and
`seed(profile = "base")`. The programmatic default stays `base` on purpose, so any caller
this table misses keeps today's behaviour; only the CLI default is `demo`.

CLI selection: `--profile=base|demo` wins over `SEED_PROFILE`, which wins over the
default (`demo`). An unknown value throws and lists the valid ones. `pnpm seed:base` is
`... db/seed.ts --profile=base`.

**Local e2e guard.** Because `pnpm seed` now creates the demo profile, a developer who
runs `pnpm seed && pnpm e2e` would run specs against data they were not written for.
`e2e/db-guard.ts` already refuses non-local databases; add a fail-fast check next to it
that stops with "run `pnpm seed:base` on a fresh database" when the `ACME` project
exists. Also say so in the README e2e section and in `playwright.config.ts`'s header.

## 3. Demo profile data

Two new projects in the existing `demo` workspace, alongside the untouched `DEMO`
project. All rows use deterministic ids and timestamps relative to seed time
(`SEED_NOW_ISO` still freezes the clock). No new statuses or issue types: the workspace
keeps the three statuses and five types it has today, which are also the defaults the app
creates for a new workspace.

### `ACME` - "Acme Storefront" (lead: Demo Member)

- Release `v2.4 Checkout`, 2 components (`Checkout`, `Catalog`), 4 labels.
- ~22 issues: 2 epics with children, stories, bugs, tasks, one subtask; mixed
  statuses, priorities, assignees, estimates, start/due dates (some overdue).
- Descriptions as TipTap JSON that passes `lib/editor/validate-content.ts`: `panel`
  (kinds `info|note|success|warning|error`), a table, a `linkEmbed` with static attrs
  (the seed must never fetch a URL), a `taskList`, and a `diagram` node. Confirm the
  exact attrs of `diagram` and `linkEmbed` from the editor extensions before writing them.
- Structured checklists (`issue_checklist_items`, separate from `taskList` in a
  description) on 2-3 issues, as acceptance criteria.
- Comments: one thread with a reply, plus real `comment_reactions` rows using emojis
  from the project's `reactionEmojis` (default `👍 🎉 ❤️ 👀 🚀`).
- 2 issue links (`blocks`, `relates`; `duplicates` is also valid), a few worklogs, and
  a few watchers.
- Sprints: one **active** ("Checkout hardening", open history rows for its issues),
  one planned, two **completed** (with outcomes) so velocity and burndown reports show
  a trend instead of a single point. Dates are chosen so the active sprint contains
  "today", the completed ones end before it and the planned one starts after it.
- One meeting with an agenda page (in the `ENG` space) and two action items.

### `MOB` - "Mobile App" (lead: Demo Owner)

- 1 release, 1 component, 2 labels.
- ~14 issues across the board columns, 1 epic with children.
- Sprints: one **active**, one planned, one completed.
- A couple of comments and worklogs.

### Open to all members

Both projects are open to every workspace member by inserting **no** `project_members`
rows: a project with no rows is unrestricted, and one row would restrict it.

### Wiki

- New space `ENG` "Engineering Handbook" with a small tree (parent + 3 children via
  `pages.parent_id`), one page with two versions and a page comment, and a
  `page_issue_refs` row back to an `ACME` ticket. `DOCS` stays untouched.
- `currentVersionId` must point at the latest version and `contentText` must match it.

### Activity

- `issue_events` for the ACME and MOB issues (created, status_changed, assigned,
  sprint_changed, comment_added, worklog_added) so issue activity feeds and any
  recent-activity widgets are not empty. Payload shapes must match what the app writes;
  copy them from the code that records each event rather than inventing them.
- 2-3 extra notifications for the demo users using valid `notification_type` values
  (`assigned`, `mentioned`, `commented`, `replied`), with the same payload keys the
  existing seeded notification uses, so the bell and inbox are alive.
- The active sprints make the home dashboard show its active-sprint card.

## 4. Constraints to respect

Database constraints (the seed fails on them):

- One active sprint per project (`sprints_one_active_per_project_idx`).
- One open `sprint_issue_history` row per issue (`sprint_issue_history_open_idx`). An
  issue carried over from the completed sprint has one closed row and one open row.
- `issues_project_number_uq`, `labels_project_name_uq`, `project_releases_project_name_uq`,
  `project_components_project_name_uq` and `issue_links_pair_type_uq` (no duplicate links).
- `projects.next_issue_number` must be above the highest seeded number: compute it from
  the data instead of hardcoding it.

App rules the schema does not enforce (the seed must respect them anyway):

- Issue-type parent rules: epics have no parent, story/task/bug are `epic_child`,
  subtasks sit under an epic child.
- Rich text passes `lib/editor/validate-content.ts` (golden rule 5), and
  `descriptionText` / `contentText` are derived from the JSON with the app's own text
  helper, not typed twice. pg_trgm is installed and there are no `tsvector` columns, so the
  plain-text columns are all that search needs.
- Ranks come from `rankBetween` / `generateNKeysBetween` (`lib/rank.ts`,
  `fractional-indexing`), one list per scope (board column, backlog, sprint, wiki
  siblings, checklist items, action items). Do not hand-type `a0..a35`.
- Every row is scoped to the `demo` workspace; no attachments (no storage objects).
- Seeded content is user content, so it stays English (golden rule 10); only the UI
  chrome changes with the locale.

Ids and idempotency:

- Deterministic ids via `seedId(key)` (sha256 of the key) so `seed-ids.ts` does not grow
  to hundreds of constants; only ids that tests need stay explicit. The result **must be
  a valid RFC 4122 UUID**: set the version nibble to 4 and the variant to `8..b`, exactly
  like the existing `00000000-0000-4000-8000-...` ids. The app validates ids with Zod's
  `z.uuid()` in 150+ places, and a raw hash would pass Postgres and then fail on the routes.
- Re-running changes nothing: `onConflictDoNothing()` plus stable ids. `onConflictDoNothing`
  only prevents duplicates; it never repairs a row a visitor edited (`demo:reset` does that).
- **`issue_events.id` is a generated identity, so event rows cannot be made idempotent by
  id.** Insert an issue's events only when that issue row was newly inserted (use
  `.returning()` on the issue insert), or skip issues that already have events. Otherwise
  a second `pnpm seed` doubles the activity feed.

## 5. Files

- `db/seed.ts` - split into `seedBase()` / `seedDemo()` / `seed(profile)`, profile
  parsing, reusable insert helpers, the new blocks. Consider `db/seed-demo.ts` for the
  extension so `seed.ts` stays readable.
- `db/seed-ids.ts` - `seedId()` helper (valid v4 UUID bits).
- `db/demo-reset.ts` - `resetDemo(profile = "demo")`.
- `package.json` - `seed:base` script.
- `.github/workflows/ci.yml` - both seed steps (e2e, Firefox weekly) use `seed:base`.
- `e2e/db-guard.ts` (or a sibling) - fail fast when the demo profile is present.
- `scripts/screenshots.ts`, `tests/demo/demo-reset.test.ts` - explicit `base`.
- `tests/demo/seed-profiles.test.ts` (new) - see section 6.
- `README.md` (setup, e2e, screenshots sections), `docs/docker.md` (A3, A6, B),
  `docs/user-guide.md`, `docs/features.md` (demo-mode paragraph), `scripts/quickstart.sh`
  (comment about `pnpm seed`), and a short `docs/decisions.md` entry for the two-profile
  rationale (CLAUDE.md: decisions.md is where "why" lives).

## 6. Verification

Automated (new `tests/demo/seed-profiles.test.ts`, runs in `pnpm vitest run`):

1. `base` produces exactly today's row counts per table (guards against accidental drift
   of the profile every other test relies on).
2. `demo` run twice gives identical row counts per table, including `issue_events`.
3. `base` followed by `demo` equals `demo` on a fresh database (the upgrade path).
4. Invariants: one active sprint per project; at most one open history row per issue;
   every issue's parent satisfies its type's `parentRule`; `next_issue_number` exceeds the
   highest issue number; every row belongs to the `demo` workspace; the new projects have
   no `project_members` rows; every seeded id passes `z.uuid()`.
5. Every seeded TipTap document passes `validate-content.ts`.
6. `demo-reset.test.ts` keeps its assertions on `base`, plus one case that
   `resetDemo("demo")` restores the demo profile after visitor edits.

Manual:

7. `pnpm seed` twice on a fresh database, then `pnpm seed:base` on another fresh one.
8. `pnpm e2e` on a fresh database seeded with `base`, and confirm the new guard stops it
   on a `demo`-seeded one.
9. Browser pass over `/w/demo` with the demo profile at 390/1280 in English and Japanese:
   projects list, both boards/backlogs, sprint pages and reports, `ENG` wiki, meeting, home,
   notifications.
10. After `pnpm demo:reset`, check the wiki template picker. The six built-in templates come
    from migration `0003`, not from the seed, and the reset truncates every `public` table.
    If a reset drops them, restore them in the reset (this predates the plan, but the richer
    demo makes the gap more visible).

Each step lands as its own conventional commit with biome, `tsc` and the relevant tests green.

## 7. Rollout order

1. Profile plumbing only (`seedBase`/`seedDemo` stub, `seedId`, `seed:base`, CI, reset
   parameter, e2e guard, tests). No data change, so everything stays green.
2. `ACME` project.
3. `MOB` project.
4. `ENG` wiki space and the ACME meeting.
5. Activity: `issue_events` and notifications.
6. Docs and the browser pass.

## 8. Decisions

- Two extra projects, ~36 tickets total.
- Both projects open to every workspace member (no `project_members` rows).
- A new `ENG` wiki space rather than extending `DOCS`.
- `Demo Sprint 1` in `DEMO` stays planned; the new projects carry the active sprints.
- CLI `pnpm seed` defaults to `demo`; the programmatic `seed()` defaults to `base`; tests
  and CI use `base`.
- ACME gets two completed sprints so reports show a trend (one more than the first draft).
- No schema change, so no migration and no human migration review is needed.
