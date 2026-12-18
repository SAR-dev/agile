# Demo seed: richer demo data with a separate e2e profile

Plan for extending `db/seed.ts`, December 18, 2026. Status: proposed (awaiting implementation).

## 1. Goal

Give people exploring the stack (and demo instances) a realistic workspace - several
projects with tickets, ongoing sprints and a real wiki - without changing the data the
e2e suite, the screenshot job and the reset test depend on today.

The two needs are different, so the seed gets **two profiles**:

- **`base`** - exactly today's seed. e2e, screenshots and `tests/demo/demo-reset.test.ts`
  keep using it, so no existing test has to change its assumptions.
- **`demo`** - `base` plus the richer content below. This is what `pnpm seed` creates by
  default (a person running the stack wants the full workspace) and what
  `pnpm demo:reset` restores.

## 2. Wiring

| Entry point | Profile | Why |
| --- | --- | --- |
| `pnpm seed` | `demo` | The normal local/docker experience; also what `docs/docker.md` A3 describes. |
| `pnpm seed:base` (new) | `base` | CI e2e job, screenshot job, reset test. |
| `pnpm demo:reset` | `demo` | Restores a demo instance to its full demo state. |
| `scripts/screenshots.ts` | `base` | `tests/screenshots-routes.test.ts` pins one seeded value per dynamic route segment. |
| `tests/demo/demo-reset.test.ts` | `base` | Keeps its exact-count assertions (2 comments, 3 memberships) valid. |
| `.github/workflows/ci.yml` e2e job | `base` | `pnpm seed` becomes `pnpm seed:base`. |

Implementation: `db/seed.ts` exports `seedBase()` and `seedDemo()` (demo = base +
extension) plus a `seed(profile)` CLI entry that reads `SEED_PROFILE` or an argv flag.

## 3. Demo profile data

Two new projects in the existing `demo` workspace, alongside the untouched `DEMO`
project. All rows use deterministic ids and timestamps relative to seed time
(`SEED_NOW_ISO` still freezes the clock).

### `ACME` - "Acme Storefront" (lead: Demo Member, open to all members)

- Release `v2.4 Checkout`, 2 components (`Checkout`, `Catalog`), 4 labels.
- ~22 issues: 2 epics with children, stories, bugs, tasks, one subtask; mixed
  statuses, priorities, assignees, estimates, start/due dates (some overdue).
- Descriptions as real TipTap JSON: panels, a table, a link embed, checklists, a
  Mermaid code block.
- Comments (a thread with a reply and a reaction-ready body), 2 issue links
  (blocks / relates), a few worklogs.
- Sprints: one **active** ("Checkout hardening", open history rows for its issues),
  one planned, one completed (with outcomes).
- One meeting with an agenda page and two action items.

### `MOB` - "Mobile App" (lead: Demo Owner, open to all members)

- 1 release, 1 component, 2 labels.
- ~14 issues across the board columns, 1 epic with children.
- Sprints: one **active**, one planned, one completed.
- A couple of comments and worklogs.

### Wiki

- New space `ENG` "Engineering Handbook" with a small tree (parent + 3 children),
  one page with two versions and a page comment, and an issue reference back to an
  `ACME` ticket. `DOCS` stays untouched.

### Activity

- 2-3 extra notifications for the demo users (assigned / mentioned / comment) so the
  bell and inbox are alive.
- The active sprints make the home dashboard show its active-sprint card.

## 4. Constraints to respect

- One active sprint per project (`sprints_one_active_per_project_idx`).
- One open `sprint_issue_history` row per issue.
- Issue-type parent rules (epic children, subtasks under epic children).
- `projects.next_issue_number` above the highest seeded number.
- Every row scoped to the `demo` workspace; no attachments (no storage objects).
- Idempotent: re-running changes nothing (`onConflictDoNothing` + stable ids).
- Deterministic ids via a `seedId(key)` helper (sha256 → UUID) so `seed-ids.ts` does
  not grow to hundreds of constants; only ids that tests need stay explicit.

## 5. Files

- `db/seed.ts` - split into `seedBase()` / `seedDemo()`, reusable insert helpers,
  the new blocks.
- `db/seed-ids.ts` - `seedId()` helper.
- `package.json` - `seed:base` script.
- `.github/workflows/ci.yml` - e2e job uses `seed:base`.
- `db/demo-reset.ts` - reset restores the `demo` profile.
- `scripts/screenshots.ts`, `tests/demo/demo-reset.test.ts` - explicit `base`.
- `README.md`, `docs/docker.md` (A3, A6, B), `docs/user-guide.md` - describe the richer demo.

## 6. Verification

1. `pnpm seed` twice on a fresh database: identical row counts (idempotent).
2. `pnpm seed:base` on a fresh database.
3. `pnpm vitest run` (seed, reset and screenshot tests).
4. `pnpm e2e` on a fresh database seeded with `base`.
5. Browser pass over `/w/demo` with the demo profile at 390/1280 in English and
   Japanese: projects list, both boards/backlogs, sprint pages, `ENG` wiki, home.

## 7. Decisions

- Two extra projects, ~36 tickets total.
- Both projects open to every workspace member (no restricted project).
- A new `ENG` wiki space rather than extending `DOCS`.
- `Demo Sprint 1` in `DEMO` stays planned; the new projects carry the active sprints.
- `pnpm seed` defaults to the `demo` profile; tests use `seed:base`.
