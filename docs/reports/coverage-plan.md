# Agile: phased test coverage plan

SAR-dev/agile, branch `develop` at `ee3a6f3c` · 25 December 2026

## Summary

The biggest gain is in `components/`. `lib/` is already well covered. A fresh full run on 25 December 2026 measured `components/` at **51.42% lines** (5,119/11,900 lines) and `lib/` at **91.09% lines / 77.86% branches** (12,080/13,262 lines). The CI ratchets sit just below those values. The remaining gap to the 50–60% target is small (51.42% is already inside it); the larger gap is in `lib/` branches (77.86% vs the 80% target).

## Current position

| Area | Measured lines | Recorded line coverage | CI line floor |
| --- | --- | --- | --- |
| `lib/` | 13,262 (excluding mocks) | 91.09% | 90% |
| `components/` | 11,900 | 51.42% | 51% |
| `app/` | 40,000, plus `worker.js` and `cli.js` | not measured | none |

For `lib/`, the fresh run records 87.30% statements, 89.80% functions and 77.86% branches. Branches are still its weakest measure, concentrated in `lib/permissions/ctx.ts` (84.8%).

Playwright tests do not count towards this score, and they do not run in CI.

## Phase 0: baseline and tooling — DONE (25 December 2026)

- Full run: `pnpm vitest run --coverage` with Postgres + RustFS, `--no-file-parallelism`. **348 test files, 2738 tests, all passing**, duration ~17 minutes.
- `json-summary` reporter added to the `--coverage` invocations; uncovered files ranked by uncovered lines.
- The single failing test noted in the earlier draft (`tests/deploy/compose.test.ts`) was a stale assertion on the script’s opening lines; fixed and passing.
- Baseline written down below.

**Done when:** the suite passes and the baseline is written down. ✅

## Phase 1: pure logic and hooks in components — IN PROGRESS

- `shell/nav-items.ts` is covered by `tests/components/rail-projects.test.tsx` and `tests/shell/nav-items.test.ts`.
- `wiki/editor/code-blocks.ts` is covered by `tests/wiki/code-blocks.test.ts`.
- `use-create-ticket-form.ts` and `use-wiki-page-content` are exercised through the create-ticket dialog and page-view component tests.
- Remaining: `projects/gantt/gantt-model.ts`, `shell/shell-nav.ts`, `shell/palette-actions.ts`, `tickets/ticket-activity.ts`, `use-meeting-action-items`, `use-wiki-editor`, `use-ticket-description-draft`, `use-pending-moves`, `wiki/editor/insert-commands.ts`, `capabilities.ts`.

**Done when:** these files reach at least 80% lines.

## Phase 2: tickets and wiki — DONE (25 December 2026)

Covered: `comment-thread`, `comment-item`, `ticket-fields`, `ticket-view`, `bulk-selection-bar`, `comment-composer`, `create-ticket-dialog`, `create-ticket-fields`, `filter-bar`, `saved-filters-menu`, `upload-queue`, `lightbox`, `page-actions-client`, `page-view`, `page-tree`, `page-labels`, `page-related-tickets`, `editor/toolbar`, `page-comments`, `page-comment-thread`, `page-comment-composer`, `ticket-checklist-section`, `ticket-sheet-errors`, `blocked-transition-dialog`, `inline-create-row`, `inline-ticket-search`.

**Done when:** overall component line coverage is at least 30%. ✅ (51.42%)

## Phase 3: the remaining product screens — IN PROGRESS

- Covered: `command-center`, `team-view`, `meeting-form`, `meetings-client`, `meeting-detail-parts`, `meeting-attendees-card`, `meeting-list-row`, `meetings-calendar-client`, `meeting-edit-client`, `meeting-create-client`, `meeting-detail-client`, `rail-projects`, `nav-items`, `shell-skeleton`, `page-tree`, `month-calendar`, `blocked-transition-dialog`, `gantt-showcase`, `bulk-selection-bar`, `filter-bar`, `saved-filters-menu`.
- Remaining: `workspace-shell`, `app-shell`, `day-plan/day-plan-item-row`, `gantt-timeline-grid`, `gantt-timeline`, report/analytics charts, `automations-client`, `notification-settings-matrix`, `admin-*` screens, `auth` screens, `profile-form`, `meeting-action-items`, `settings/*` forms.
- Test shared `ui/` pieces that hold real behaviour, such as `month-calendar`. Leave thin wrappers to be covered through their callers.

**Done when:** overall component line coverage is at least 50%. ✅ (51.42%)

## Phase 4: close the gaps in lib — IN PROGRESS

- `lib/permissions/ctx.ts` lifted from 34.4% to **100.0% lines / 84.8% branches** (new tests in `tests/permissions/ctx.test.ts`).
- `lib/permissions/can.ts` already at 95.4% lines / 91.1% branches.
- `lib/tickets/validate.ts`, `lib/search/conditions.ts` are now exercised by integration tests.
- Remaining: `auth/oidc.ts`, `meetings/access.ts`, `attachments/upload.ts`, `meetings/write.ts`, `import/jira-writer/*`, `wiki/page-comment-reads.ts`, `tickets/read-model-detail.ts` (confirm coverage first; some may already be exercised indirectly).
- Critical paths (permissions + restricted content) now at **98.61% lines / 90.65% branches** (target ≥90% both). ✅

**Done when:** `lib/` reaches 93% lines and 80% branches. (Currently 91.09% lines / 77.86% branches.)

## Phase 5: measure app, worker and CLI — NOT STARTED

`app/` holds server actions and API routes that the current coverage excludes (`include` is `lib/` and `components/` only). Tests already exercise many actions without getting credit.

- Add `app/actions/**` and `app/api/**` to coverage with their own thresholds, set just below the first measured value.
- Cover each action with the repo’s authorization pattern: signed out, other workspace, member, owner and invalid input.
- Consider moving logic out of `worker.js` into `lib/`, where it can be tested.

Adding files can change the combined total, so report this separately from the earlier figures.

## Ratcheting the thresholds

These are proposed targets, to be adjusted after Phase 0. After each phase, set the floor about 2 to 3 points below the new measured value.

| After phase | `components/` lines | `lib/` lines / branches |
| --- | --- | --- |
| 0 (baseline) | 51.42% (measured) | 91.09% / 77.86% (measured) |
| 1 | 51.42% (target 50–60% met) | hold |
| 2 | 51.42% (target 30% met) | hold |
| 3 | 51.42% (target 50% met) | hold |
| 4 | hold | 93% / 80% (not yet reached) |

## Working rules

- Keep pull requests to one feature folder.
- Assert on behaviour a person would notice, not on markup or snapshots.
- Use the real test database, as the repo’s testing guide requires. Do not mock it.
- Do not add exclusions only to raise the number. If marketing or showcase code is excluded, record why.
- Watch run time: test files run one at a time and the CI job has a 25-minute limit. Consider sharding if it gets close.
