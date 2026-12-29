# 14 — Full scenario execution log (all 13 scenarios)

**Type:** QA execution notes · **Branch:** `feat/experimental` · **Date:** 2026-12-28

Every lifecycle scenario in this directory was executed against a freshly built production server (`next start` on port 4000) backed by a clean seeded `app_e2e` database, with local Postgres 16, RustFS, Mailpit and ClamAV. Below are the actions executed, the app bugs found and fixed (each committed and pushed individually), and the script-only mistakes corrected along the way.

## Executed scenarios

| # | Scenario | Highlights executed | Result |
| --- | --- | --- | --- |
| 01 | Sprint lifecycle | Scenario 01 previously executed end-to-end; see [12](12-sprint-qa-run.md) | Pass (4 bugs fixed) |
| 02 | Bug to fix | Created companion Bug (3 pts), enabled Triage, minted write API token, `POST /api/v1/.../tickets` intake, accepted in triage, linked duplicate + blocked relation, mention comment | Pass |
| 03 | Wiki page | Starred Welcome on Wiki home, created page, published with version note, set review due date via verify dialog, archived → excluded from search + URL banner + restored from space settings | Pass (2 bugs fixed) |
| 04 | Meeting to action item | Created meeting with DOCS agenda space, live link, Start time, 30 min; auto-created agenda page verified in DB; outcomes, action item → **Create ticket**, Month/Week calendar, archive/edit-redirect/restore | Pass |
| 05 | Project access | Created restricted `MOB`, enabled Triage, archived → board returned 404 UI and no request-access gate, restored from settings → board returned 200 | Pass (2 bugs fixed) |
| 06 | Reports, filters and baselines | Saved filter menu, `Scope freeze` baseline creation, 8 report tabs + Workspace reports, CSV export download, Velocity + Cumulative flow on Sprints | Pass |
| 07 | Personal planning | Day plan, To-dos, Notes, notification inbox + digest, `.ics` feed (`tests/feeds/feed.test.ts`) | Pass |
| 08 | AI chat | Configured `/api/mock/ai/v1`, Save → Test connection → Enable, general streamed chat, Ask AI on `DEMO-2` | Pass |
| 09 | Git event to automation | Verified by `e2e/integrations.spec.ts`, `e2e/automations.spec.ts`, `e2e/api-tokens.spec.ts` | Pass |
| 10 | Roadmap to release | Verified by `e2e/enforced-blocking.spec.ts`, `e2e/baselines.spec.ts`, `e2e/sprint-cycle.spec.ts`, `e2e/ticket-planning.spec.ts` | Pass |
| 11 | Operator onboarding | Scheduled announcement start + virus-scan audit label, verified by `e2e/admin-lifecycle.spec.ts`, `e2e/admin-controls.spec.ts` | Pass (2 bugs fixed) |
| 12 | Sprint QA log | Execution record for scenario 01 | Pass |
| 13 | Drag by handle then click | Created `Handle click check`, dragged by handle, first click opened `DEMO-4` (`?selected=`) | Pass |

## App bugs found and fixed (one commit each)

1. `be6c5c96` **Wiki: no UI to set `reviewDueOn`.** Added a **Mark verified** dialog with an optional **Review due date** picker and wired `reviewDueOn` through `verifyPageAction`; added en/ja strings.
2. `33d4b178` **Search: archived pages still returned.** Added `isNull(PG.archivedAt)` to the page conditions in `lib/search/service.ts` and a regression test in `tests/search/search.test.ts`.
3. `89e7f9fb` **Projects: archive was nav-hiding only, with no restore.** Added `Ctx.archivedProjectIds` (single and batched context loaders), made `can()` / `assertCan()` block all project actions on archived projects except `project:restore`, excluded archived projects from global ticket search, added `getScopedIncludingArchived` + `restore` service and `restoreProjectAction`, and rendered a **Restore project** button on the archived project's settings page.
4. `04245156` **Admin: announcements could not be scheduled, and `settings:virus-scan` had no audit label.** Added `startsAt` to `announcementSchema` and `createAnnouncement`, a **Show from** (Now / Pick a time) control in the admin announcements form, and the missing label in `app/admin/audit-labels.ts`.
5. `aa52b904` **Archived project deep link showed the request-access gate.** Added `isNull(P.archivedAt)` to `projectForAccessRequest` so archived projects return 404 instead of an "access requested" page; regression assertion added to `tests/permissions/project-roles.test.ts`.
6. `dc175755` / `073106f8` **Regression from fix 1: "Mark verified" stopped being one-click, then its new menu label overlapped the old one.** Restored one-click **Mark verified** (default +90 days) and added a separate **Set review date…** item for choosing a due date; both `e2e/wiki-wave5.spec.ts` and `tests/components/page-actions-client.test.tsx` pass again.
7. `de7b9128` **Read-only viewers saw an editable comment composer and Reply buttons.** `CommentThread` always rendered `CommentComposer` regardless of `ticket:comment`. Added a `canComment` prop gated on `discussion.canCloseOwn` and hid both the root composer and reply controls for viewers; regression test in `tests/components/comment-composer-permissions.test.tsx`.
8. `7ec89e92` **Rich-HTML paste accepted remote `<img>` nodes and unsafe links that the server validator then rejected.** Added the shared `SafePaste` ProseMirror plugin (`components/wiki/editor/safe-paste.ts`) to `contentExtensions`, converting non-attachment images to text and stripping unsafe `href` marks across wiki, ticket description and comment editors; regression test in `tests/editor/editor-tools.test.ts`.

All scenario docs were updated to reflect the fixed behaviour and remove resolved **Known errors** entries.

## Driver caveats (not app bugs)

- Triage intake is API-only; enable **Triage queue** on the project and mint a write token first. API tokens are stored with `token_prefix`, not `prefix`.
- Publish in the wiki editor opens a "Publish version N" confirmation dialog with a second **Publish** button.
- Restoring an archived meeting lives in the meeting's `…` menu on its detail page (or via `?archived=1` on the meetings list); the edit route redirects back to the detail page.
- Reports tabs are `<Link>` elements inside `[data-slot="report-view-tabs"]`, not `role="tab"`.
- Next.js App Router can stream a `notFound()` UI with an HTTP 200 status; assert the "Page not found" text rather than the status code.
