# Meetings UI: what is done and what remains

Repo `SAR-dev/agile`, branch `develop`, base commit `945774a`. Source plan: `meetings-ui-plan.md`.
Patch: `meetings-phase1-2-3.patch` (4 commits, apply with `git am`).

## Status against the plan

| Plan item                              | Status       | Notes                                               |
| -------------------------------------- | ------------ | --------------------------------------------------- |
| Phase 0: label and copy                | **Not done** | See below.                                          |
| Phase 1: attendees card, shared form   | Done         | Two gaps listed under "Known gaps".                 |
| Phase 2: meeting attachments           | Done         | Migration `0016` still needs human review.          |
| Phase 3: pages instead of the modal    | Done         | This patch.                                         |
| Phase 4: detail page as a reading view | **Not done** | See below.                                          |
| Phase 5: list page                     | **Not done** | See below.                                          |
| Phase 6: extras                        | **Not done** | Optional per the plan.                              |
| Commit 8: docs, showcase, mock API     | Partly       | Docs for phases 1 to 3 are in; see "Cross-cutting". |

Commit order in the patch differs slightly from the plan: attendees form, owner column, attachments, pages. The plan put pages before the migration. Nothing depends on that order.

## What the Phase 3 commit did

- `meetings/new` and `meetings/[meetingId]/edit` pages, each with a `loading.tsx` (`MeetingFormSkeleton`).
- New redirects to the list without `issue:create`; edit redirects to the meeting without `issue:edit` or when archived. Server actions remain the authority.
- "New meeting" and the new "Edit meeting" button are `<Link>`s. The create dialog and `MeetingEditForm` are gone.
- Edit holds the version it opened on as `expectedUpdatedAt`; both pages stay busy while navigating.
- Cancel is a link that asks before discarding edits to any field (new `discard*` strings in en and ja). `beforeunload` still covers reload and tab close.
- Screenshot routes for the two new pages, e2e moved to the page flow, docs updated.
- Fixed phase 1 and 2 lint failures (attendees card handlers, formatting in four test files and `meeting-attachments.tsx`) so `biome ci` passes.

## Remaining work

### Phase 0: label and copy (do first, Phase 4 needs the provider helper)

- Rename `meetings.videoUrl` in `messages/en.json` from "Video link" to "Live meeting link"; update `ja.json` in the same commit. The column `video_url` and the Zod field `videoUrl` stay.
- Placeholder `https://meet.google.com/...` on the input in `components/meetings/meeting-form.tsx`.
- Provider detection (Zoom, Google Meet, Microsoft Teams, other) from the hostname. Put it in a small pure helper (suggested: `lib/meetings/provider.ts`) returning a label key and icon. It never fetches the URL. Keep the https-only validation.
- Tests: unit tests for the helper (subdomains, lookalike hosts such as `zoom.us.evil.example`, invalid URLs).
- Commit: `feat(meetings): rename video link to Live meeting link, provider label`.

### Phase 4: detail page as a reading view

Current state: the detail page already lost its inline edit form and has an Edit link. What is left:

- Header: title, time-state lozenge (Upcoming, Today, Past, Archived), date, time, duration, kind, **Join** button labelled by provider.
- Archive and restore move into a `...` menu (`dropdown-menu`).
- Outcomes: formatted read-only text with an inline Edit for people who can edit. Today `MeetingOutcomes` is always an editor.
- Two-column layout: right column has the attendee list and a details card (location, live link with copy button, created by, last updated). Mobile stacks the right column under the header, above the agenda.
- "Copy invite details" button (title, time, link).
- Action items stay interactive; attachments stay as a file list.
- Tests: update `meeting-detail-client.test.tsx`; add cases for each time-state, the Join label, the menu, and outcomes read-only versus edit.
- Showcase demo for the new header and details card before use.

### Phase 5: list page

- Group by day: Today, Tomorrow, then dates (Upcoming); Past keeps Load more.
- Row (about 44px, whole row a `<Link>`): time column, title, kind lozenge, icons for live link and attachments, attendee avatar stack with "+N", action-item progress bar.
- Search box and kind filter chips; "Show archived" stays.
- `EmptyState` with a primary "New meeting" action.
- Decide where search and filters run. The current list is paged by a server cursor, so filtering only the loaded rows would be misleading. Either extend `listMeetings` and `listMeetingsAction` with `query` and `kind` (preferred, needs Zod and tests), or label the filter as applying to loaded rows.
- Showcase demo for the list row first. Update `meetings-client.test.tsx` and e2e.

### Phase 6: extras (optional)

- "Add attendees from last <kind> meeting" on the form.
- Default location and link from the previous meeting of the same kind.
- Both need a small read (suggested: last meeting of a kind in the project) behind `can()` and workspace scope.

### Cross-cutting (finish with the last commit)

- **Showcase:** `app/showcase/meetings-demos.tsx` still contains its own mock "create meeting" dialog (`meeting-create-dialog`), which no longer matches the app. Replace it with a demo of `MeetingForm`, and add demos for the Phase 4 and 5 components.
- **Mock API:** phase 2 added `attachmentCount` to the mock types and fixtures. Re-check `lib/mock/types.ts`, `lib/mock/data/*`, `lib/mock/api.ts`, `README.md` and the mock tests if Phase 4 or 5 change the list shape (for example a progress field).
- **Docs:** `user-guide.md`, `architecture.md`, `ui-checklist.md` for each new phase; update the `design-system` skill if a new pattern is introduced (time-state lozenge, grouped list row).
- **i18n:** every string in `en.json` and `ja.json` together; check Japanese line breaks at 1280px and 390px (not yet done for phases 1 to 3).
- **Golden rules:** workspace-scoped queries, `can()`, Zod at every boundary, tokens only (no raw hex, no `dark:`).

## Known gaps in what is already delivered

1. **Sticky footer on small screens.** The plan's Phase 1 asks for a sticky Cancel and Save footer on mobile. `MeetingForm` does not do this yet.
2. **Attachments card position on the edit page.** It sits below the form, not above the buttons as drawn in the plan. Buttons default to `type="submit"` inside a `<form>`, so the card cannot live inside it as is. Options: keep it below, or give the footer buttons a `form="..."` attribute and move them out of the form element.
3. **Leaving via the shell.** Cancel asks before discarding, and `beforeunload` covers reload. Clicking a sidebar or breadcrumb link while the form is dirty still leaves without asking, because those are client-side navigations.
4. **Tests not run here.** There was no Postgres or dev stack, so `tests/meetings/meetings.test.ts`, the rest of the DB-backed suite and the Playwright specs (including the updated `e2e/meetings.spec.ts`) have not been run. Run `pnpm vitest run` and `pnpm e2e` before merging. Component tests, `tsc` and `biome ci` pass.
5. **Migration review.** `db/migrations/0016_attachment_meeting_owner.sql` is hand-written; golden rule 7 requires a human review before it is applied anywhere except local dev.
6. **No Next.js build.** The new pages were type-checked but `next build` was not run.

## Suggested order

1. Phase 0 (small, unblocks the Join button).
2. Phase 4, then its showcase demo and docs.
3. Phase 5, deciding server-side filtering first.
4. Phase 6 if wanted.
5. Showcase cleanup, mock and docs sweep, Japanese layout check.
6. Fix gaps 1 to 3 along the way; run the full suite and e2e at the end.
