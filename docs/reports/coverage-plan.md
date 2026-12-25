# Agile: phased test coverage plan

SAR-dev/agile, branch `develop` at `ee3a6f3c` · 25 December 2026

## Summary

The biggest gain is in `components/`. `lib/` is already well covered, while components had a recorded line coverage of about 2.6%. Start by getting a fresh baseline, then work through components from pure logic to complex screens, raising the CI thresholds after each phase.

The percentages here come from a comment in `vitest.config.mts` dated 13 December 2026, not from a full run. The components figure may be out of date, because there are now many component tests.

## Current position

| Area | Size (approx. lines) | Recorded line coverage | CI line floor |
| --- | --- | --- | --- |
| `lib/` | 44,700 (excluding mocks) | 89.95% | 85% |
| `components/` | 51,900 | about 2.6% | 2% |
| `app/` | 40,000, plus `worker.js` and `cli.js` | not measured | none |

For `lib/`, the same comment records 85.57% statements, 87.8% functions and 74.29% branches. Branches are its weakest measure.

Playwright tests do not count towards this score, and they do not run in CI.

## Phase 0: baseline and tooling

- Run `pnpm vitest run --coverage` with Postgres and S3-compatible storage available, and record all four measures for `lib/` and `components/`.
- Add the `json-summary` and `html` reporters alongside `text-summary`, so uncovered files and branches are visible.
- Fix or explain any failing tests. In a partial run (the first of six slices), one test in `tests/deploy/compose.test.ts` failed on a check of a script’s opening lines. It was not investigated, so it may or may not fail in CI.
- Re-rank the files in the later phases by uncovered lines.

**Done when:** the suite passes and the baseline is written down.

## Phase 1: pure logic and hooks in components

These need little or no rendering, so they are the cheapest lines to cover.

- Models and navigation: `projects/gantt/gantt-model.ts`, `shell/nav-items.ts`, `shell/shell-nav.ts`, `shell/palette-actions.ts`, `tickets/ticket-activity.ts`.
- Hooks: `use-meeting-action-items`, `use-wiki-editor`, `use-ticket-description-draft`, `use-wiki-page-content`, `use-pending-moves`, `use-create-ticket-form`.
- Editor helpers: `wiki/editor/insert-commands.ts`, `capabilities.ts`, `code-blocks.ts`.

Check existing coverage for each first, since some may already be exercised indirectly.

**Done when:** these files reach at least 80% lines.

## Phase 2: tickets and wiki

These two folders hold about 23,600 lines, close to half of all component code.

- Tickets: `comment-thread`, `comment-item`, `ticket-fields`, `ticket-view`, `bulk-selection-bar`, `comment-composer`.
- Wiki: `page-actions-client`, `page-tree`, `page-view`, `editor/toolbar`.

Several already have related tests, so extend those for error states, read-only permissions, empty states and failed saves.

**Done when:** overall component line coverage is at least 30%.

## Phase 3: the remaining product screens

- Meetings, shell, projects (including the Gantt timeline), board and day plan, about 12,200 lines together.
- Then reports, comments, automations, settings and auth.
- Test shared `ui/` pieces that hold real behaviour, such as `month-calendar`. Leave thin wrappers to be covered through their callers.

**Done when:** overall component line coverage is at least 50%.

## Phase 4: close the gaps in lib

The files below had no direct import from a test in a text search. They may still be covered indirectly, so confirm with the Phase 0 report.

- Permissions and security: `auth/oidc.ts`, `meetings/access.ts`.
- Data writes: `attachments/upload.ts`, `meetings/write.ts`, the two writers in `import/jira-writer/`.
- Reads and rules: `wiki/page-comment-reads.ts`, `tickets/read-model-detail.ts`, `tickets/validate.ts`, `search/conditions.ts`.

Concentrate on branches: rejected input, cross-workspace access and failure paths.

**Done when:** `lib/` reaches 93% lines and 80% branches.

## Phase 5: measure app, worker and CLI

`app/` holds server actions and API routes that the current score leaves out. Tests already exercise some of them without getting credit.

- Add `app/actions/**` and `app/api/**` to coverage with their own thresholds, set just below the first measured value.
- Cover each action with the repo’s authorization pattern: signed out, other workspace, member, owner and invalid input.
- Consider moving logic out of `worker.js` into `lib/`, where it can be tested.

Adding files can change the combined total, so report this separately from the earlier figures.

## Ratcheting the thresholds

These are proposed targets, to be adjusted after Phase 0. After each phase, set the floor about 2 to 3 points below the new measured value.

| After phase | `components/` lines | `lib/` lines / branches |
| --- | --- | --- |
| 1 | 10% or baseline + 5 points, whichever is higher | hold current floors |
| 2 | 30% | hold |
| 3 | 50% | hold |
| 4 | hold | 93% / 80% |

## Working rules

- Keep pull requests to one feature folder.
- Assert on behaviour a person would notice, not on markup or snapshots.
- Use the real test database, as the repo’s testing guide requires. Do not mock it.
- Do not add exclusions only to raise the number. If marketing or showcase code is excluded, record why.
- Watch run time: test files run one at a time and the CI job has a 25-minute limit. Consider sharding if it gets close.
