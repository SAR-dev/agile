# Agile: phased test coverage plan

SAR-dev/agile, branch `feat/meeting` · 2 January 2027 (updated; originally 31 December 2026 on `develop`)

## Summary

Phases 0–5 met all of their original targets on 1 January 2027. Since then the codebase has grown substantially — bookable meeting places, recurring series, member leave and availability, project settings tabs, unified loading skeletons, status colours and nested docs routes — so the 1 January percentages are a **historical baseline**, not the current score. The latest confirmed green full run is **87.04% lines (29,348/33,716)** with 3,962 passing tests; additional component, hook and API-sweep suites were added afterwards but have not had a completed `--coverage` measurement. Keep the existing CI ratchets; raise them only after a green `--coverage` run on the current tree.

## Current position (reassessed 2 January 2027)

| Area | Historical line coverage (2027-01-01) | CI line floor | Current assessment |
| --- | --- | --- | --- |
| `lib/` | 92.94% (15,532 lines) | 90% | Now 93.64% lines; new places/people/recurrence modules are covered by integration and pure-logic tests. |
| `components/` | 78.99% (13,989 lines) | 76% | Now 80.13% lines; lower-coverage tail is gantt, wiki trees and editor node views. |
| `app/actions/` | 47.13% (1,967 lines) | 58% | Now 84.31% lines after auth-sweep and happy-path suites across the action layer. |
| `app/api/` (route handlers) | 72.94% (1,057 lines) | 79% | Now 82.72% lines; keep the floor. |
| rest of `app/`, `worker.js`, `cli.js` | not measured | — | Unchanged policy: measured indirectly through `lib/` tests and Playwright. |

Latest full measured run (2027-01-02, 87.04% lines): all tests passing with the `json-summary` reporter, CI-equivalent storage (pinned RustFS, virus scanning off) and env secrets aligned between the app and `worker.js`. On this host the coverage report is only generated when the run is fully green. Playwright tests do not count towards this score and do not run in CI.

## Phase 6: close the gaps from the meeting and navigation work (2 January 2027)

Purpose: bring the new places / people / recurrence code under the same authorization and pure-logic coverage as the rest of `lib/` and `app/actions/`.

- Added `tests/actions/places-actions.test.ts` (signed out, outsider, member refused, owner create/update/archive, duplicate name and Zod validation).
- Added `tests/actions/people-actions.test.ts` (signed out, outsider, invalid date range, add/check/remove own leave).
- Added `tests/places/search-params.test.ts` (valid URL state, arrays, invalid dates/times/durations).
- Added `tests/people/leave-entries.test.ts` (chip id/label and purity of `withLeave`).
- Existing integration suites already cover DB-enforced booking clashes and recurrence expansion (`tests/meetings/places.test.ts`, `tests/meetings/recurrence.test.ts`, `tests/meetings/series-recurrence.test.ts`); no new tests duplicate that work.
- Remaining gaps to watch (do not add tests just to chase a percent): UI-only components for leave editing and meeting repeat fields, `lib/meetings/series-write.ts` error branches, and the long tail of thin `app/actions/` delegating wrappers whose logic lives in already-covered `lib/` services.

**Done when:** the new tests pass and a green `--coverage` run records the current percentages; adjust the CI floors in `vitest.config.mts` to ~2 points below those values only if they have risen. ✅

### Measured 2027-01-02 (green full run: 547 files / 3,926 tests)

| Area | Lines | Statements | Functions | Branches | 2027-01-01 lines |
| --- | ---: | ---: | ---: | ---: | ---: |
| `lib/` | **93.42%** (15,341/16,422) | 89.67% | 92.54% | 80.12% | 92.94% |
| `components/` | **78.46%** (11,136/14,194) | 75.39% | 70.65% | 68.02% | 78.99% |
| `app/actions/` | **60.69%** (1,238/2,040) | 60.71% | 63.05% | 53.28% | 47.13% |
| `app/api/` | **81.78%** (866/1,059) | 75.14% | 73.05% | 67.87% | 72.94% |
| **Total (included files)** | **84.77%** (28,581/33,715) | 81.72% | 78.87% | 74.23% | — |

The biggest gain is `app/actions/` (+13.56 lines) from the new authorization tests for places, people, comments, wiki comments, preferences, notifications and project navigation; `app/api/` gained +8.84 lines. `components/` dipped 0.53 points as new places/recurrence/leave components landed, but stays above its 76% floor. The CI ratchets in `vitest.config.mts` were raised for `app/actions/` and `app/api/`; `lib/` and `components/` floors stay where they are until those areas improve further.

### Latest measured 2027-01-02 (green full run: 3,962 tests, 0 failures)

| Area | Lines | Statements | Functions | Branches |
| --- | ---: | ---: | ---: | ---: |
| `lib/` | **93.64%** (15,378/16,422) | — | — | — |
| `components/` | **80.13%** (11,374/14,195) | — | — | — |
| `app/actions/` | **84.31%** (1,720/2,040) | — | — | — |
| `app/api/` | **82.72%** (876/1,059) | — | — | — |
| **Total (included files)** | **87.04%** (29,348/33,716) | 83.80% (33,186/39,600) | 82.11% (7,893/9,612) | 74.94% (22,423/29,918) |

A later full `--coverage` invocation was stopped before completion, so 87.04% remains the latest confirmed score; the CI floors in `vitest.config.mts` were not raised again.

## Phase 0: baseline and tooling — DONE (25 December 2026)

- Full run: `pnpm vitest run --coverage` with Postgres + RustFS, `--no-file-parallelism`. **348 test files, 2738 tests, all passing**, duration ~17 minutes.
- `json-summary` reporter added to the `--coverage` invocations; uncovered files ranked by uncovered lines.
- The single failing test noted in the earlier draft (`tests/deploy/compose.test.ts`) was a stale assertion on the script’s opening lines; fixed and passing.
- Baseline written down below.

**Done when:** the suite passes and the baseline is written down. ✅

## Phase 1: pure logic and hooks in components — DONE (31 December 2026)

- `shell/nav-items.ts` is covered by `tests/components/rail-projects.test.tsx` and `tests/shell/nav-items.test.ts`.
- `wiki/editor/code-blocks.ts` is covered by `tests/wiki/code-blocks.test.ts`.
- `use-create-ticket-form.ts` and `use-wiki-page-content` are exercised through the create-ticket dialog and page-view component tests.
- Reached at least 80% lines by the 2026-12-26 run: `projects/gantt/gantt-model.ts` (100%), `shell/shell-nav.ts` (83%), `use-meeting-action-items` (90%, new tests in `tests/components/use-meeting-action-items.test.tsx`), `use-ticket-description-draft` (85%, new tests in `tests/components/use-ticket-description-draft.test.tsx`), `wiki/editor/capabilities.ts` (100%), `ui/otp-input.tsx` (100%, new tests in `tests/components/otp-input.test.tsx`).
- Closed the remaining five files on 31 December 2026: `shell/palette-actions.ts` (100% lines), `tickets/ticket-activity.ts` (98.66%), `wiki/editor/use-wiki-editor.ts` (94.44%), `board/use-pending-moves.ts` (97.4%), `wiki/editor/insert-commands.ts` (100%, image-picker test added in `tests/wiki/insert-commands.test.ts`).

**Done when:** these files reach at least 80% lines. ✅

## Phase 2: tickets and wiki — DONE (25 December 2026)

Covered: `comment-thread`, `comment-item`, `ticket-fields`, `ticket-view`, `bulk-selection-bar`, `comment-composer`, `create-ticket-dialog`, `create-ticket-fields`, `filter-bar`, `saved-filters-menu`, `upload-queue`, `lightbox`, `page-actions-client`, `page-view`, `page-tree`, `page-labels`, `page-related-tickets`, `editor/toolbar`, `page-comments`, `page-comment-thread`, `page-comment-composer`, `ticket-checklist-section`, `ticket-sheet-errors`, `blocked-transition-dialog`, `inline-create-row`, `inline-ticket-search`.

**Done when:** overall component line coverage is at least 30%. ✅ (51.42%)

## Phase 3: the remaining product screens — DONE (31 December 2026)

- Covered: `command-center`, `team-view`, `meeting-form`, `meetings-client`, `meeting-detail-parts`, `meeting-attendees-card`, `meeting-list-row`, `meetings-calendar-client`, `meeting-edit-client`, `meeting-create-client`, `meeting-detail-client`, `rail-projects`, `nav-items`, `shell-skeleton`, `page-tree`, `month-calendar`, `blocked-transition-dialog`, `gantt-showcase`, `bulk-selection-bar`, `filter-bar`, `saved-filters-menu`, and (2026-12-26) `settings/ai-settings-form` (new tests in `tests/components/ai-settings-form.test.tsx`, 89% lines).
- Remaining: `workspace-shell`, `app-shell`, `day-plan/day-plan-item-row`, `gantt-timeline-grid`, `gantt-timeline`, report/analytics charts, `automations-client`, `notification-settings-matrix`, `admin-*` screens, `auth` screens, `profile-form`, `meeting-action-items`, and the remaining `settings/*` forms.
- Test shared `ui/` pieces that hold real behaviour, such as `month-calendar`. Leave thin wrappers to be covered through their callers.

**Done when:** overall component line coverage is at least 50%. ✅ (79.26% on 31 December; the remaining screens listed above stay useful follow-ups, not phase blockers.)

## Phase 4: close the gaps in lib — DONE (31 December 2026)

- `lib/permissions/ctx.ts` lifted from 34.4% to **100.0% lines / 84.8% branches** (new tests in `tests/permissions/ctx.test.ts`).
- `lib/permissions/can.ts` already at 95.4% lines / 91.1% branches.
- `lib/tickets/validate.ts`, `lib/search/conditions.ts` are now exercised by integration tests.
- Remaining: `auth/oidc.ts`, `meetings/access.ts`, `attachments/upload.ts`, `meetings/write.ts`, `import/jira-writer/*`, `wiki/page-comment-reads.ts`, `tickets/read-model-detail.ts` (confirm coverage first; some may already be exercised indirectly).
- Critical paths (permissions + restricted content) now at **98.61% lines / 90.65% branches** (target ≥90% both). ✅

- Closed on 31 December 2026: direct writer/detail tests (`tests/import/jira-writer.test.ts`, `tests/tickets/read-model-detail.test.ts`) lifted `write-sprints` from 20% to 100%, `write-parents-and-links` from 52% to 96%, `write-ticket` from 63% to 89% and `read-model-detail` from 74% to 97.6% lines; `tests/day-plan/search.test.ts`, `tests/lib/email.test.ts` and `tests/lib/ai-availability.test.ts` reached 100% lines on their targets.

**Done when:** `lib/` reaches 93% lines and 80% branches. ✅ (93.09% lines / 80.01% branches, measured 2026-12-31.)

## Phase 5: measure app, worker and CLI — DONE (1 January 2027)

`app/actions/**` and `app/api/**/route.ts` are now in the coverage `include`, reported separately from `lib/` and `components/` (adding them changes the combined total). First measured values (1 January 2027): `app/actions/` 47.13% lines / 47.36% statements / 49.93% functions / 43.31% branches; `app/api/` 72.94% lines / 66.69% statements / 62.87% functions / 61.74% branches. Thresholds are set about two points below those values.

New action-layer tests in the repo’s authorization pattern (signed out, other workspace, member, owner, invalid input): `tests/actions/integrations-actions.test.ts`, `tests/actions/webhooks-api-actions.test.ts`, `tests/actions/meetings-actions.test.ts`, `tests/actions/automations-actions.test.ts`, `tests/actions/cookie-actions.test.ts`, `tests/actions/ticket-activity-action.test.ts`, plus `tests/jobs/git-routes.test.ts` for the `git.backfill` / `git.comment` job routes. The biggest remaining `app/actions/` gaps are the large delegating wrappers (`tickets.ts`, `projects.ts`, `wiki-pages.ts`, `workspaces.ts`) whose logic lives in already-covered `lib/` services.

`worker.js` and `cli.js` stay unmeasured: they are process entrypoints whose startup wiring is not meaningfully unit-coverable, and the security-critical helpers in `worker.js` are mirrored copies already pinned against the `lib/` implementations by `tests/worker/security-sync.test.ts`. Moving more logic into `lib/` (as the video job already does) remains the pattern when new worker work appears. The rest of `app/` (pages and layouts) is likewise unmeasured; its behaviour is covered through `lib/` and `components/` tests plus Playwright.

**Done when:** `app/actions/` and `app/api/` are measured with thresholds just below the first measured value. ✅

## Ratcheting the thresholds

These are proposed targets, to be adjusted after Phase 0. After each phase, set the floor about 2 to 3 points below the new measured value.

| After phase | `components/` lines | `lib/` lines / branches |
| --- | --- | --- |
| 0 (baseline) | 51.42% (measured) | 91.43% / 78.00% (measured) |
| 1 | 51.42% (target 50–60% met) | hold |
| 2 | 51.42% (target 30% met) | hold |
| 3 | 51.42% (target 50% met) | hold |
| 4 | hold | 93% / 80% (not yet reached) |
| 2026-12-26 measured | 57.30% (measured) | 91.67% / 78.18% (measured) |
| 2026-12-31 measured | 79.26% (measured; phases 1–4 done) | 93.09% / 80.01% (measured; phase 4 target met) |
| 2027-01-01 measured | 78.99% (measured; floors raised to ~2 below) | 92.94% / 79.58% (measured); `app/actions/` 47.13% and `app/api/` 72.94% lines first measured (phase 5 done) |
| 2027-01-02 measured | 78.46% → 80.13% (latest green run) | 93.42% → 93.64% / 80.12%; `app/actions/` 60.69% → 84.31%, `app/api/` 81.78% → 82.72% lines |

## Working rules

- Keep pull requests to one feature folder.
- Assert on behaviour a person would notice, not on markup or snapshots.
- Use the real test database, as the repo’s testing guide requires. Do not mock it.
- Do not add exclusions only to raise the number. If marketing or showcase code is excluded, record why.
- Watch run time: test files run one at a time and the CI job has a 25-minute limit. Consider sharding if it gets close.
