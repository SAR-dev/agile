# Progressive disclosure for issue and wiki pages: plan

**Status:** Phase 1 implemented; Phases 3, 4 and 6 partially. Through later work, wiki detail rows are summary sections, page reactions are quiet, the wiki header shows one meta row, and the comment action line is quiet until focus. Not done: Phase 2 (the issue sidebar still renders every field as a picker, `IssueFieldsClient` is mounted twice, no `Show N more fields`, no activity paging), Phase 5 (editors, pickers and option lists still load up front), the collapsed one-line composer (Phase 4), moving Watch/Star/Full width into the wiki `...` menu, and capping wiki comments at 5. The page-level **Add** menu was later replaced by inline collapsible sections (see the design-system skill).

**Goal.** A page opens as a calm summary of the data. Two things stay out of the way until asked for:

1. **Editing controls** (pickers, inputs, add buttons, editors, dropzones, empty sections).
2. **Detail** (full lists of people, files, links and history, and secondary metadata). Show a count or the top few first; reveal the rest on demand.

Someone who opens an issue or a wiki page to read it should see the content and the few facts that matter, not a form and not every related record.

**Non-goals.** No new features, no permission changes, no data-model changes. Every option and every piece of data that exists today stays reachable; it just moves behind an explicit action. Readers without edit rights already see less, so the editing half of this plan is about editors; the detail half helps everyone.

## Defaults (final)

These values are decided. Change them only through a follow-up PR, in one place per row.

| Setting | Default |
| --- | --- |
| Editing model | Per-element, on demand; no page-wide edit mode |
| Empty sections and fields | Hidden until added (required custom fields always visible) |
| People lists (watchers) | Count only; list opens in a popover |
| Other lists (children, links, dev, attachments, worklogs, mentioned-in, backlinks, related issues) | Count (or total) plus the first 3; `Show all N` for the rest |
| Issue activity tab | Latest 10 events; `Show older` |
| Wiki comments | Latest 5 root comments; `Show N earlier comments`; replies preview the latest 2 |
| Issue comments | Existing paging (20 roots, latest 2 replies) unchanged |
| Comment composer | Collapsed one-line field; expands on focus; collapses when empty and blurred |
| Issue header | Title, status transition, `...` menu; Watch is an icon with the watcher count |
| Wiki header | Edit primary, `...` menu for the rest; Star shown filled only when starred |
| Wiki meta line | `Updated <time> by <name>`; version, views and draft note on demand |
| Dates (issue) | One line `Created ... · Updated ...`; `Resolved ...` only when resolved |
| Issue sidebar fields | Fields with a value plus status and assignee; the rest behind `Show N more fields` and `Add` |
| Reactions (wiki) | Only reactions with a count, plus a quiet `React` |
| Show-by-exception items | Failing checks, open blockers and overdue dates stay visible even when their list is collapsed |
| Persistence | None: caps, expanded lists and `Show N more fields` reset on each visit |
| Touch and keyboard | Every reveal works on focus and tap; 44px targets on touch |
| Loading | Editors, pickers and option lists load on first open (Phase 5) |

## Current state (what is on screen or loaded at first load)

### Editing controls

| | Issue page (`components/issues/issue-view.tsx`) | Wiki page (`components/wiki/page-view.tsx`) |
| --- | --- | --- |
| Header | Key, inline title, branch copy, Watch, custom-actions menu, more menu, copy link | Full-width toggle, Edit, Watch, Star, `...` menu |
| Details | A picker control for every field (status, assignee, estimate, labels, dates, parent, each custom field, watchers add) | Labels (chips plus add input), Related issues (+ Add), Attachments (+ Add) |
| Sections | Checklist add input even when empty, child/linked issues (+ Add), attachment dropzone, Log time button | Reactions picker row |
| Discussion | Full rich composer open on top (9 formatting buttons, @, attach, Send) | Rich composer open on top |

### Detail shown by default (audit)

| Surface | Shown today | Why it is too much |
| --- | --- | --- |
| Issue: watchers (`watcher-list.tsx`) | Every watcher as a row: avatar, name, reason lozenge, expiry, remove button | A count says enough ("3 watching"); who watches matters only when managing |
| Issue: dates | Created, Updated and Resolved rows (Resolved is `—` until done) | Three rows for one line of information; Resolved is noise until set |
| Issue: worklogs | Every entry with avatar, name, date, comment and delete | The total and count answer most questions |
| Issue: attachments | Image grid plus a file list with uploader, size and time | Thumbnails or names are enough; uploader and time are secondary |
| Issue: child issues | Every child with type, status, points and assignee | "3 of 5 done" plus compact rows covers it |
| Issue: linked issues | Every link in every relation group | Count per relation and the first few |
| Issue: development | Each link with branch, sha, author, ref and timestamp | State and title first; the technical detail on expand |
| Issue: mentioned in | Every wiki page that mentions it | Count and first few |
| Issue: activity tab | The whole event list | Latest events, older on demand |
| Issue: fields rendered twice | `IssueFieldsClient` is mounted once for narrow and once for wide screens, so both copies exist in the DOM | Double the pickers and state; one should render |
| Issue: option lists | Members, candidate parents, releases, components, sprints and labels are all loaded and passed down on every visit (`lib/issues/view-data.ts`) | Only needed if someone opens a picker |
| Wiki: header meta | Editor, updated, version, draft note and view count in one line, plus a verification badge | Keep "updated by"; the rest is on demand |
| Wiki: related issues | A bordered card per issue | Compact chips with a count |
| Wiki: linked from | A card per backlink | Count and first few |
| Wiki: attachments | Every file with size, uploader avatar, status and download | Names and count first |
| Wiki: reactions | Every default emoji rendered as a button, even at zero | Only reactions that exist; the rest behind `React` |
| Wiki: comments | Every root comment rendered (the service loads up to 500 with rich bodies) | Latest few first, earlier on demand |
| Wiki: member list | All workspace members sent to the client for mentions | Load when someone types `@` |
| Wiki: permissions | Page permission rows passed to the actions menu on every load | Needed only inside the permissions dialog |

## Problems

1. **Form-first.** Every field renders as a control, so reading looks like editing.
2. **Empty sections shout.** Titles, empty messages and add buttons render with nothing to show.
3. **Scattered add buttons.** Each section has its own, in a different place and style.
4. **Open composers.** A big rich editor sits above every discussion before anyone decided to write.
5. **Lists instead of summaries.** Full people, file, link and event lists are the default, even where a count answers the question.
6. **Over-fetching.** Editors, pickers and their option lists load for every visit, though most visits only read.

## Principles

- **Read mode is the default.** Values are plain text, chips and lozenges. No bordered inputs, no chevrons, no dropzones.
- **Empty means hidden.** A section or field with no data is not rendered. It appears after it is added.
- **Summary first, detail on demand.** A list of people, files, links, entries or events shows a count (or a total) and at most the first 3 items. "Show all N", or clicking the count, reveals the rest. People lists show a count by default.
- **Show by exception.** State that is usually unremarkable stays hidden: no Resolved date until resolved, no verification line until a page has verification state, no zero-count reactions.
- **Secondary metadata on hover, focus or expand.** Uploader, size, timestamps, watch reasons and technical detail are not part of the first look.
- **One place to add.** A single `Add` menu per page lists what can be added. Choosing an item reveals that section in edit state.
- **Edit in place, on demand.** Clicking a value (or its hover/focus pencil) opens its editor where it is. Save or Escape returns to read mode. No page-wide edit mode.
- **Always reachable.** Every reveal works by keyboard and on touch (no hover-only access) and has an accessible name.
- **Keep it simple.** Reuse the existing pickers, dialogs, editors and list components. The change is *when* and *how much* renders, plus a small shared kit.

## Proposed behaviour

### Issue page

- **Header:** key, title, status transition and one `...` menu (Watch, Copy link, Copy branch, Clone, Move, Archive, custom actions). Watch is a quiet icon with the watcher count.
- **Details sidebar:** fields with a value, plus status and assignee. Clicking a value opens the existing picker in a popover. Other empty fields sit behind `Show N more fields` and in `Add`. Required custom fields always show.
- **Watchers:** one line, `3 watching`. Clicking it opens a popover with the list (avatar, name, reason) and add/remove. The Watch toggle stays in the header menu.
- **Dates:** one muted line, `Created Dec 7 · Updated 2h ago`. `Resolved ...` is added only when resolved.
- **Description:** rendered content only. Click, or `Edit` on hover/focus, opens the editor. If empty, one muted line `Add a description`.
- **Checklist, relations, dev, attachments, worklogs, mentioned-in:** render only with data, in summary form:
  - Child issues: `3 of 5 done` plus the first 3 rows (key, title, status). Points and assignee appear on expand.
  - Linked issues: per relation, a count and the first 3.
  - Development: state and title; branch, sha, author and times on expand.
  - Attachments: up to 4 thumbnails or file chips and `+N more`; uploader, size and date in the preview.
  - Worklogs: `Spent 3h 20m · 5 entries`; the latest 3 on expand, with delete there.
  - Mentioned in: count and the first 3.
  - Add controls move to `Add` and appear as a quiet action on the section header once it exists. The attachment dropzone shows only while dragging a file over the page or after Add > Attachment.
- **Discussion:** one-line `Add a comment...` that expands to the full composer on focus and collapses when empty. Comments keep their paging. The Activity tab shows the latest 10 events with `Show older`.
- **Layout:** one `IssueFieldsClient` instance, placed by CSS or a single breakpoint hook, not two mounted copies.

### Wiki page

- **Header:** Edit stays primary. Watch, Star, Full width and Copy link go in `...`. Star shows filled only when starred.
- **Meta line:** `Updated 2h ago by Rafi`. Version, view count and draft note appear in a small details popover or in `...`.
- **Verification:** shown only when the page has verification state.
- **Meta block:** only non-empty rows. Labels as chips; related issues as compact chips with count; linked-from as a count and the first 3; attachments as a count and the first 3 names. `Add` lists Label, Related issue and Attachment.
- **Reactions:** existing reactions with counts, plus a quiet `React`.
- **Discussion:** collapsed composer; latest 5 comments with `Show N earlier comments`; replies already preview the latest 2.

### Shared behaviour

- Hover and focus reveal a small pencil on editable values; touch shows a normal 44px tap target.
- Opening an editor moves focus into it; closing returns focus to the value.
- Unsaved edits keep the existing draft handling and are not lost when a section collapses.

## Shared kit

New `components/disclosure/`:

- `editable-value.tsx` - read display, hover/focus pencil, opens a popover or inline editor with the existing picker.
- `add-menu.tsx` - the page's single `Add` dropdown.
- `collapsed-composer.tsx` - one-line trigger that expands to the real composer on focus.
- `use-revealed.ts` - which optional sections the person has revealed this visit.
- `count-popover.tsx` - a count (`3 watching`, `5 entries`) that opens a popover with the full list. Used for watchers and any people list.
- `summary-list.tsx` - renders the first N items, a `+N more` / `Show all` control, and an optional count heading. Used for children, links, attachments, worklogs, backlinks, mentioned-in, events.

Rules for adopters: render nothing when empty and not revealed; no add button next to an empty section; cap lists at 3 (people lists show a count only); secondary metadata goes in the expanded or preview state.

## Phases

### Phase 1: Shared kit, empty-hidden and count-first rules

- Build the six pieces, with a `/showcase` section.
- Hide empty sections on both pages.
- Apply the cheap summary fixes that need no new interaction: watchers as a count popover, single dates line, no zero-count reactions, verification only when set, worklog and attachment totals.

**Done when:** an issue and a wiki page with no optional data show only title, content and discussion, and no page lists more than 3 related records by default.

### Phase 2: Issue page

- Header consolidation, sidebar read mode with `Show N more fields` and `Add`, click-to-edit description, summary forms for children, links, dev, attachments, worklogs, mentioned-in, activity paging, and a single `IssueFieldsClient` instance.

**Done when:** an editor opening an issue sees values and summaries, not controls, and every previous edit or detail is reachable in at most two clicks.

### Phase 3: Wiki page

- Header and meta-line trimming, non-empty meta rows in summary form, `Add` menu, quiet reactions, latest-5 comments with `Show earlier`.

### Phase 4: Collapsed comment composer (both pages)

- `CommentComposer` and the wiki composer start collapsed and expand on focus.

### Phase 5: Load on demand

- Lazy-load (`next/dynamic`) the TipTap editors, pickers and dialogs on first open.
- Stop loading option lists up front: fetch members, candidate parents, releases, components, sprints and labels when a picker first opens (`lib/issues/view-data.ts`); fetch the wiki member list on `@` and page permissions when the permissions dialog opens; cap wiki comments loaded at first render (the service's 500-row window) and page the rest.
- Measure first-load JS and payload before and after.

### Phase 6: Tests, i18n, docs

- Component tests for the kit; update e2e specs that click always-visible controls or read full lists.
- Add strings (`Add`, `Add a comment...`, `Add a description`, `Show N more fields`, `N watching`, `Show all N`, `+N more`) to `en.json` and `ja.json` together.
- Screenshots at 1280px and 390px, English and Japanese; update `docs/ui-checklist.md` and `docs/features.md`.

## Decisions

The full set of values is in the Defaults table above. In short:

1. Per-element, on-demand editing; no global edit mode.
2. Empty sections are hidden, not collapsed or greyed out.
3. One `Add` menu per page replaces scattered add buttons.
4. People lists default to a count; other lists default to the first 3 plus a count.
5. The default cap (3) and the "Show N more fields" state are not persisted; they reset each visit.
6. Read-only viewers keep today's view minus empty sections, with the same summary-first lists.

## Risks

- **Discoverability.** People may not realise values are editable or that more is behind a count. Mitigation: hover/focus pencil, counts styled as buttons, an always-visible `Add` for editors.
- **Touch and keyboard.** Hover-only reveals would lock out phones and keyboard users; every reveal must also work on focus and tap.
- **Hiding too much.** Counts can hide what someone needs (for example a failing build in the dev section). Show by exception: keep failures, blockers and overdue states visible even when the list is collapsed.
- **Layout shift.** An editor or list expanding in place must not push content unexpectedly; reserve height and animate sparingly.
- **E2E churn.** Many specs assume visible controls or full lists. Update them in the same PR as each page.
- **Required fields.** Required custom fields must stay visible when empty so the issue can still be completed.
- **Lazy option lists.** A picker that fetches on open needs a loading state and error handling; keep the current value visible while it loads.
