# E2E lifecycle tests: reorganization and missing scenarios

Branch: `feat/experimental`. Status: final plan. Scope: this document only; no tests moved or added yet.
Based on reading the code and specs. No tests have been run.

## 1. Layout

| Current | New |
| --- | --- |
| `e2e/admin-lifecycle.spec.ts` | `e2e/lifecycle/admin.spec.ts` |
| `e2e/attachments-lifecycle.spec.ts` | `e2e/lifecycle/attachments.spec.ts` |
| `e2e/wiki-lifecycle.spec.ts` | `e2e/lifecycle/wiki.spec.ts` |
| `e2e/sprint-cycle.spec.ts` | `e2e/lifecycle/sprint.spec.ts` |
| `e2e/ticket-flow-p0.spec.ts` | `e2e/lifecycle/ticket.spec.ts` |
| `e2e/ticket-flow.spec.ts` | `e2e/lifecycle/ticket-upload.spec.ts` |
| `e2e/status-transitions.spec.ts` | `e2e/lifecycle/ticket-status.spec.ts` |
| `e2e/archive-children.spec.ts` | `e2e/lifecycle/ticket-archive.spec.ts` |
| new | `e2e/lifecycle/project.spec.ts` |
| new | `e2e/lifecycle/release.spec.ts` |
| new | `e2e/lifecycle/meeting.spec.ts` |

Other specs stay where they are.

### Move checklist

- Use `git mv` so history follows the files.
- Change relative imports one level up: `./helpers`, `./fixtures` and `./db-guard` become `../helpers` and so on; `../db/seed-ids` in the wiki spec becomes `../../db/seed-ids`.
- Update the WebKit `testMatch` in `playwright.config.ts`, which names `e2e/sprint-cycle.spec.ts` and `e2e/ticket-flow-p0.spec.ts`. Keep `e2e/login.spec.ts` as it is.
- Update the comment in `e2e/browser-scenarios.spec.ts` that mentions `admin-lifecycle`.
- Update comments that name old files: `ticket-flow.spec.ts` (mentions `ticket-flow-p0.spec.ts`) and `enforced-blocking.spec.ts` (mentions `status-transitions.spec.ts`).
- `testDir: "e2e"` already covers subfolders.
- Run order changes with the new paths. With one worker and a shared seeded database, run the full suite to catch order dependencies.
- Do the move in its own commit, before adding tests.

## 2. Missing scenarios

"Missing" means no matching test was found by searching `e2e/`.

| ID | Priority | File | Scenario | Expected result |
| --- | --- | --- | --- | --- |
| LS1 | P0 | sprint | Delete an empty planned sprint | Sprint is gone after reload |
| LS2 | P0 | sprint | Delete a planned sprint that holds a ticket | Refused; sprint and ticket remain |
| LP1 | P0 | project | Archive a project, then restore it | Project and its tickets are usable again |
| LP2 | P1 | project | Member without restore permission opens an archived project | Restore is not available |
| LR1 | P0 | release | Move a release from planned to active to released to archived | Each state persists after reload |
| LR2 | P1 | release | Attempt a transition the service does not allow | Not offered in the UI, or refused |
| LM1 | P1 | meeting | Archive a meeting, then restore it | Edit link and edit page work again |

LM1: the current test checks that "Restore meeting" is visible but never clicks it.

Already covered elsewhere, so not repeated here: invite accept, revoke, resend and expiry; wiki page and space restore; draft discard; starting a second sprint while one is active (`board-dnd.spec.ts`); ticket restore from Trash; access request approve and deny.

## 3. Conventions for new tests

- Each test creates its own data with a unique name, and does not change seeded records.
- Reuse `e2e/helpers.ts`.
- Assert persistence with a reload.
- Keep the existing ID style in test titles (`LS1: ...`).

## 4. Done when

`pnpm biome ci .`, `pnpm tsc --noEmit` and the full `pnpm e2e` run all pass.

## 5. Order of work

1. Move the eight existing specs, apply the checklist, run the full suite.
2. Add the P0 scenarios: LS1, LS2, LP1, LR1.
3. Add the P1 scenarios: LP2, LR2, LM1.
