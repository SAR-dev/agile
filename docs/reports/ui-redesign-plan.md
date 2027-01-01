# UI redesign requirements — problem and solution ideas

Repo `SAR-dev/agile`, branch `feat/new-nav` at `d8bd1e59`. Desktop only: this app is becoming the desktop product, and mobile will be a separate application. Findings come from reading the code; nothing below is implemented yet except where noted.

## Summary

| # | Requirement | Problem today | Solution idea |
|---|---|---|---|
| 1 | Top bar Create without `+`, same size as Ask AI | `Create` is `h-8 px-3` with a `Plus` icon; Ask AI is `size="sm"` (`h-7 px-2.5`) | Remove `Plus`, use `size="sm"` (no icon), keep label |
| 2 | Remove ticket modal | `TicketSheet` renders a Radix `Sheet` overlay below 768px | Always dock; delete modal branch |
| 3 | Starred project selected → both project and **Projects** active | Already true in `rail.tsx` + `nav-items.ts` | Keep; add a regression test |
| 4 | Project page headers (title/subtitle, selected sidebar menu + counts, vertically centered) | Board shows `PLT board` + `All tickets` | Project header shows active sidebar section + counts, vertically centered |
| 5 | Parent breadcrumb: no edit button; parent key and own key same clickable design | Pencil picker in `ParentTrail`; own key is plain text | Remove Pencil; render both as `<TicketKey>`/link |
| 6 | Docked ticket details: trim fields + SQL; action cluster beside Ask AI | Full `getTicketViewData` shared with details page; watcher count and field inputs shown; actions and Ask AI both `ml-auto` | Dedicated light loader for docked view; read-only detail rows; group actions next to Ask AI |
| 7 | Top-center search input never minimizes | `data-compact` shrinks it to `30px` when docked | Keep fixed width; drop `data-compact` shrink |
| 8 | Project settings field grouping | One long ungrouped `grid gap-1.5` stack | Group by section with headings and spacing |
| 9 | Rename "Notifications and webhooks" → "Webhooks" | `nav.webhooks` string | Change `en`/`ja` messages |
| 10 | Automations "Use" recipe flow | "Use" fills a form far below with no visual cue | Split into tabs (Recipes / Rules / Runs) or open a recipe dialog prefilled with a visible summary |
| 11 | Remove "View profile" from assignee pickers | `PersonLink` next to `AssigneePicker` in `ticket-fields.tsx` | Delete that link from every assignee field |
| 12 | Parent edit in accordion below description, not right-side form | `parentRow` in full-page right column | Move `ParentPicker` into `TicketRelationsSection` parent row |
| 13 | Workflows: modal to create new workflow; same for similar inline-create rows | Select + new-workflow input side by side; similar rows in settings | Replace with "New workflow" button + `Dialog`; apply to similar create rows |
| 14 | 500 opening a wiki page from `/w/northstar/wiki/ENG` | Unguarded `resolvePageLinks` / `renderWikiHtml` in view route | Reproduce, guard/fix the cause, add an error boundary and integration test |
| 15 | Wiki create modal: blank page last, card-sized; remove button from search row | Blank page is a small button inside `TemplatePicker` search row | Render blank page as last full-size option card |
| 16 | Wiki editor nav + floating add button | "Saved just now" width jitter, no Delete, `+` button transparent | Fixed-width status slot, explicit Delete action, `bg-popover` on add button |
| 17 | Remove mobile-only components/designs | `MobileNav`, `max-sm`/`max-md` rules, phone layouts across shell and components | Delete mobile-only paths and responsive branches; desktop-only CSS |
| 18 | AI chat history polish | Small headings unclear, search hidden when empty, selected row subtle, project selector above Recents | Smaller headings, always-visible search, stronger selected bg, remove project selector |
| 19 | `PageHeader` top/bottom padding | `px-5 pb-3` with no top padding, so divider/items are uneven | Fixed height + `items-center`, no asymmetric vertical padding |
| 20 | "Save view" modal clips the form | Sticky `DialogHeader`/`DialogFooter` negative margins calibrated to `gap-4` clash with a nested `<form className="gap-3">` | Use `contents` on header/body/footer forms (or align gaps); audit all dialogs for the same clipping |
| 21 | Project name max 15 characters | `createProjectSchema.name` allows 120; `updateProjectSchema` allows 120; DB column is unbounded `text`; longer seeded names (e.g. `Demo Project`, `Demo Engineering`) exceed 15 | Lower schema limits to 15, add `maxLength={15}` in create/edit inputs, add DB CHECK `char_length(name) <= 15` in a new migration, shorten seed names |
| 22 | Clean Docker volumes before starting | Existing Compose volumes hold old DB/storage state | `docker compose -p jira-wiki --env-file .env.production ... down -v` (and verify no stale volumes) before starting the new stack; re-migrate/reseed |

---

## 1. Top bar Create button

**Problem:** `components/shell/create-menu.tsx:64-70` renders `<Plus className="size-4" />` inside a default-size `Button` (`h-8 px-3`). The top-bar "Ask AI" button (`components/projects/project-chat-panel.tsx:115-133`) uses `size="sm"` (`h-7 px-2.5`, 13px text) with no icon. The `+` also collapses to a square `size-8 px-0` on `max-sm` / `compact`.

**Solution idea:** remove `<Plus>`; use `size="sm"` on the trigger, keep `t("create")` visible (no `sr-only` hiding), and remove the `max-sm:size-8` / `compact` size overrides so it matches Ask AI at every desktop width. Update `tests/components/app-shell.test.tsx` and the create-menu test if any.

## 2. Remove the ticket modal

**Problem:** `components/tickets/ticket-sheet.tsx:31-48,225-263` draws a docked `<ShellDock kind="ticket">` when `wide && available`, otherwise a modal `<Sheet><SheetContent>` (used below 768px). `useWideScreen` (`components/projects/use-wide-screen.ts:5-17`) is the only reason the modal path survives.

**Solution idea:** always render the docked portal branch; delete the Radix `Sheet` fallback, `useWideScreen` usage here, and the modal-specific classes/widths (`w-full sm:max-w-full`). `TicketView` in side-panel mode (`panel={!fullPage}`) remains. Update `docs/reports/ticket-ui-redesign-handover.md` and any sheet tests that assert modal rendering.

## 3. Starred project active state

**Problem:** reported that only one is active — but code already does this: `components/shell/nav-items.ts:180-186` sets `projects` active for `isProjectSection(section) || section === "projects"`, and `components/shell/workspace-shell.tsx:427-439` sets the starred row active for `project.projectKey === projectKey`; `components/shell/rail.tsx:13-17,51-89` applies `ROW_ACTIVE` and `aria-current="page"` to both.

**Solution idea:** no code change needed; add an integration/component test asserting both `Projects` and the starred project carry `aria-current="page"` on a project route. Confirm by eye.

## 4. Project page header

**Problem:** `app/w/[ws]/p/[key]/board/page.tsx:212-244` passes `title={scopedSprint?.name ?? t("keyBoard", { key: project.key })}` (`"{key} board"`) and `meta` = `t("scopeAll")` ("All tickets") / sprint range+points. Other project pages similarly pass generic titles and subtitles. `PageHeader` (`components/shell/page-header.tsx`) is not vertically centered (see #19).

**Solution idea:** for project pages, make `PageHeader` show the **selected sidebar menu** (active `SidebarItem.label`, icon, and its badge/count when present — e.g. `Board · 12 tickets`, `Tickets · 42`, `Sprints · 3`) instead of `{key} board` + `All tickets`; project key lives in the top-bar breadcrumb and sidebar `ProjectCard`, so it need not be repeated. Provide the active sidebar label/count from `sidebarFor` (or a small `useProjectHeader` helper) and pass it to `PageHeader` uniformly across project pages. Combine with #19 (fixed height, vertical centering).


## 5. Parent breadcrumb edit button and key styling

**Problem:** `components/tickets/parent-trail.tsx:33-47,59-78` shows a `Pencil` button opening `<ParentPicker>` and `updateTicketAction`. Full-page header (`components/tickets/ticket-header.tsx:270-282`) renders the own key as `<span>{ticketKey}</span>`; panel header (`components/tickets/ticket-sheet.tsx:147-151`) uses `<h2 className="font-mono text-sm font-semibold">`. Parent link and own key look different and own key is not a link.

**Solution idea:** remove the Pencil button and `ParentPicker` from `ParentTrail` (parent editing moves to #12); render the parent key as `<TicketKey>` inside a `<Link href="/w/{ws}/tickets/{parentKey}">` and render the own key with the same `<TicketKey>` component as a clickable link too (to the ticket's permalink `/w/{ws}/tickets/{key}`), in both full page and docked panel. Keep the `●` and `/` separators, use `Tooltip` for the title.

## 6. Docked ticket details: lighter view, read-only fields, action cluster

**Problem:**
- `components/tickets/ticket-view.tsx:206-215` + `ticket-header.tsx:194` show the watcher count (`Watchers: N`) in the panel.
- `components/tickets/ticket-view.tsx:281-326` renders interactive `<CollapsibleSectionGroup>` inputs (checklist, relations, attachments, time tracking) between description and comments in the panel too.
- `lib/tickets/view-data.ts:130-264` loads everything (members, labels, sprints, all tickets for parent candidates, comments, attachments, backlinks, worklogs, statuses, types, fields, releases, components, AI settings, custom actions, dev links, branch targets, transition rules) for both full page and panel.
- `components/tickets/ticket-sheet.tsx:165-173`: actions slot has `ml-auto` and `TicketSheetAskAi` (`ticket-sheet-chat.tsx:28-43`) also has `ml-auto`, so actions sit apart/centered rather than beside Ask AI.

**Solution idea:**
- Introduce `getDockedTicketViewData` (or a `mode: "panel" | "page"` option) that skips heavy/irrelevant loaders: `listTickets` parent candidates, `ticketBacklinks`, `listWorklogs`, `listDevLinks`, `listBranchTargets` (unless create-branch is required), `getUploadLimitsSafe`, and trims `people`/`labels` to what the panel shows; keep core ticket, statuses, members for assignee display, and comments for the discussion tab. Keep `getTicketViewData` for the full page. Add a test asserting the panel loader does not call the skipped services and that SQL column selection is minimal.
- In `panel` mode, hide the watcher count (keep a simple Watch toggle icon button with no count), hide the editable section group, and render read-only detail rows in the same style as the full-page read view (`CollapsibleSection` read values from `ticket-fields.tsx`/`ticket-relations-section.tsx`), with a hint "Edit on the full ticket page" and a link. Parent edit moves to #12 on the full page only.
- In `ticket-sheet.tsx`, put the action buttons (`actionsSlot`) and `<TicketSheetAskAi>` in one right-aligned flex cluster next to the close button (remove both `ml-auto` on individual items; cluster gets `ml-auto gap-1.5`), so create branch, watch, link, more options sit immediately beside Ask AI.


## 7. Top-center search input always same size

**Problem:** `components/shell/app-shell.tsx:212-220`: search button is `size-[30px]` below `lg`, `lg:w-60` at `lg+`, and `data-compact:w-[30px]` shrinks it again when `compact={docked}` (`workspace-shell.tsx:477`).

**Solution idea:** keep a fixed `w-60` (or `w-56`) at all desktop widths and remove `data-compact` shrink and the `size-[30px]` fallback; the button is `h-[30px]` so vertical height stays constant. Hide the label/kbd only when truly narrow, never the width. Update `tests/components/app-shell.test.tsx:81-88`.

## 8. Project settings grouping

**Problem:** `app/w/[ws]/p/[key]/settings/project-settings-client.tsx:191-329` puts name, key, description, lead, cycle settings, triage settings, and Save in one `grid gap-1.5` stack inside one `Section`.

**Solution idea:** split the General tab into labelled groups in separate bordered cards or sub-sections with headings: **Details** (name, key read-only, description, lead), **Cycle automation** (enable, weeks), **Triage queue** (enable, require priority, assignees), each with consistent 12/16px gap and its own explanatory text; one Save footer at the bottom. Keep `max-w-2xl` left aligned. Add a component test asserting the group headings.

## 9. Rename "Notifications and webhooks"

**Problem:** `messages/en.json:197` `nav.webhooks = "Notifications and webhooks"` (JA equivalent at `messages/ja.json:197`), used by the settings nav item, breadcrumb, and page header (`app/w/[ws]/settings/webhooks/page.tsx:26-27`).

**Solution idea:** change `nav.webhooks` to `"Webhooks"` in en/ja; check docs references (`docs/user-guide.md:216`). No other code change.

## 10. Automations "Use" recipe flow

**Problem:** `app/w/[ws]/settings/automations/automations-client.tsx:136,196-213,229-240`: clicking **Use** on an `OptionCardGrid` recipe calls `applyRecipe` → `loadForm`, silently filling a form further down the page (`RuleForm` remounted via `key={form.version}`). No scroll, no visible confirmation of which recipe was applied. No tabs on the page; navigation is via Settings sidebar.

**Solution idea:** give the automations page local `Tabs` (`components/ui/tabs.tsx`): **Recipes**, **Rules**, **Run history** (keeping the `?recipe=` deep link). Clicking **Use** switches to the **Rules** tab, opens a dedicated "New rule from <recipe>" panel/dialog at the top with a visible summary of trigger/conditions/actions, and shows a "Save rule" primary action; alternatively apply the recipe and scroll/focus the form with a highlighted recipe banner. Prefer the dialog + visible preview. Apply the same clarity to chat-presets **Use** (`webhooks-client.tsx:183-201`) if it has the same silent-fill problem. Add a test that clicking Use shows the recipe name and prefilled trigger before saving.

## 11. Remove "View profile" next to assignee pickers

**Problem:** `components/tickets/ticket-fields.tsx:300-314` renders `<AssigneePicker>` followed by `<PersonLink id={ticket.assignee.id}>{t("viewProfile")}</PersonLink>`; used in panel grid (`:438`) and full-page primary fields (`:491`). The "View profile" key also exists in account/sidenav menus, which should stay.

**Solution idea:** remove the `PersonLink` from the assignee row in `ticket-fields.tsx` (and any other assignee/reporter field that shows the same link); keep `nav.viewProfile` in `nav-items.ts` and `user-menu.tsx` for account navigation. Update `tests/components/ticket-fields.test.tsx`.

## 12. Parent edit in the accordion below description

**Problem:** full-page right column `components/tickets/ticket-fields.tsx:383-387,520-525` has `parentRow` with `<ParentPicker>`; the accordion `TicketRelationsSection` (`components/tickets/ticket-relations-section.tsx:108-117`) only shows a read-only `<Link>` to the parent. `ParentTrail` (breadcrumb) also has an edit picker (removed in #5).

**Solution idea:** delete `parentRow` from the right-side field column; render `<ParentPicker>` inside the `data-slot="parent-ticket"` row in `TicketRelationsSection` (shown when `canEdit`), with the same `updateTicketAction({ parentId })` call and optimistic refresh used by `ticket-fields.tsx` `runField`. Keep the read-only link when the viewer cannot edit. Add a test for editing parent from the relations section.

## 13. Modal for creating a new workflow (and similar inline-create rows)

**Problem:** `app/w/[ws]/settings/workflows/workflows-client.tsx:69-96` puts a workflow `<Select>` next to an inline "new workflow" `<form>` with `Input` + Create button. Similar "select + inline create" rows exist in `settings/statuses/statuses-client.tsx:208-242`, `settings/types/types-client.tsx:207`, `settings/tokens/tokens-client.tsx:138`, `p/[key]/settings/project-settings-client.tsx:341-354` (new label), `components-client.tsx:156`, `fields-client.tsx:219`, `releases-client.tsx:168`, `settings/webhooks/*`, and `rule-form.tsx:159`.

**Solution idea:** in Workflows, replace the inline create form with a **New workflow** button that opens a `Dialog` containing name, description (if applicable), and status mapping; on submit, create and select the new workflow. Audit the similar rows above and convert the ones that mix selection with creation to the same button + modal pattern (prioritise workflows, statuses, types, labels; leave simple single-field "add a token/endpoint" forms if a modal adds no clarity).


## 14. 500 opening a wiki page from `/w/northstar/wiki/ENG`

**Problem:** "Internal server error" is Next.js' generic 500 (no such string in app source; app copy is "Something went wrong"). `app/w/[ws]/wiki/[space]/[pageId]/page.tsx:64` calls `resolvePageLinks(...)` without `.catch`, `:83` `pageChatConfig(...)`, `:103` `renderWikiHtml(...)`; `lib/wiki/page-links.ts:31-65` throws `NotFoundError` when no membership; `lib/wiki/render-html.ts:29-45` uses runtime `createRequire("jsdom")`. Neighbouring loads are guarded with `.catch`. There is no `error.tsx` under `app/w/[ws]/wiki/`, so the root 500 page (`components/system/error-500-page.tsx`) shows.

**Solution idea:** reproduce against the `northstar` workspace/ENG space (check whether `/w/northstar/wiki/ENG` is a space key, a page id, or an alias to `DEMO`→`ENG` via `lib/mock/api.ts:111`), capture the server stack trace, and fix the specific throw (likely unguarded `resolvePageLinks`/`renderWikiHtml` or a missing space/page). Add `.catch` fallbacks for non-critical enrichment, add `app/w/[ws]/wiki/error.tsx` that renders `SegmentErrorPage` inside the shell, and add an integration test for opening a wiki page from a project-linked space with and without page links.

## 15. Wiki create-page modal: blank page last as a card

**Problem:** `components/wiki/template-picker.tsx:69-90` renders a search input row with a small "Blank page" button inside it (`:82-84`), then template cards (`:110-133`). `space-overview-client.tsx:70` defaults `templateId = "blank"`.

**Solution idea:** remove the "Blank page" button from the search row; render a **Blank page** card as the last item in the template card grid (same size and hover/selection styling, plain-page preview icon), keep `"blank"` as the default selection, and update `tests/wiki` / showcase demos (`app/showcase/demos/wiki-demos.tsx`, `extensions-demos.tsx`).

## 16. Wiki editor top bar and floating add button

**Problem:**
- `components/wiki/editor/page-editor.tsx:263-279` top bar: `RecordButtons` (microphone/screen record), AI, spacer, `toolbarRight`.
- `app/w/[ws]/wiki/[space]/[pageId]/edit/editor-toolbar.tsx:45-69`: `DraftSavedIndicator` (`components/wiki/draft-saved-indicator.tsx:14-32`) renders status text that changes width as the message changes ("Saving…", "Saved just now"), shifting Publish and the `...` menu; `...` contains only **Discard draft** (`:59-61`), no Delete page action. Published-view Archive lives in `components/wiki/page-actions-client.tsx:477-482`.
- `components/wiki/editor/block-plus-menu.tsx:33-46`: `BubbleMenu` has no background and the `+` button uses `variant="ghost"`, so it is transparent; compare `components/wiki/editor/bubble-menu.tsx:185-190` (`bg-popover border shadow-md`).

**Solution idea:** give the save-status slot a fixed width (`w-32 text-right truncate`) so no other control moves; group the top bar as `left controls | status | ... | Publish` with consistent 28px heights; add an explicit **Delete page** (or "Delete" with confirmation) action to the editor overflow menu using the existing archive/delete action (clarify whether hard delete or archive is wanted). Give the `+` bubble menu `bg-popover border border-border shadow-md rounded-md` and `variant="ghost"` (or solid `bg-card`) so it reads as a button.


## 17. Remove mobile-only components and designs

**Problem:** `components/shell/mobile-nav.tsx` (wired in `workspace-shell.tsx:17,456-466` and `app-shell.tsx:253-254,273`), `useWideScreen`, `max-sm:` / `max-md:` / `md:hidden` / `side-narrow` rules across ~30 files (shell, wiki space drawer in `wiki-space-shell.tsx:67-98`, bottom-sheet `create-ticket-dialog.tsx:270`, admin responsive tables, `scripts/screenshots.ts` mobile viewport, `tests/components/*` mobile tests), and CSS breakpoints in `app/globals.css:382-406`.

**Solution idea:** delete `MobileNav` and its slots/props from `AppShell`/`WorkspaceShell`; remove `mobileNav` from `ShellContext`; remove `max-sm`, `max-md`, `md:hidden`, `sm:hidden`, `side-narrow` branches and bottom-sheet styling so desktop layouts apply at every width; keep `useWideScreen` only if docked panels still need it (rename to `useDockedLayout` or inline a `min-width` check); drop `SCREENSHOT_VIEWPORT=mobile` support and mobile screenshots/tests; update `docs/architecture/09-search-navigation-ui.md`, design-system skill, and `README.md` to state desktop-only. Replace the phone dropdown account menu with the desktop account sidebar everywhere.

## 18. AI chat history polish

**Problem:**
- `components/projects/project-chat-history.tsx:17` `SECTION_TITLE = "px-2 pb-1 text-xs font-medium text-muted-foreground"` — Folders, Projects, Recents and Pinned headings are too large.
- `project-chat-history.tsx:100-116`: the "Search chats" `<Input>` is only rendered when `history.status !== "error" && history.chats.length > 0`, so it disappears on an empty/fresh history.
- `components/projects/project-chat-history-row.tsx:99,123`: row has `bg-muted`, selected button uses `aria-[current=true]:bg-primary-subtle` — low contrast against the row background.
- `project-chat-history.tsx:188-206` renders a **Projects** section above **Recents**; `components/projects/project-chat-full.tsx:212-224` also renders a project `<Select>` in the chat header.

**Solution idea:** shrink `SECTION_TITLE` to `text-[11px] font-semibold tracking-wider uppercase text-muted-foreground` (same treatment as rail "Starred"); always render the search input (remove the `history.chats.length > 0` condition, keep it disabled during error/loading); give selected chat rows a clear solid highlight (`bg-primary-subtle` with `text-primary-strong` and a left primary accent on the `<li>`, or `bg-card ring-1 ring-primary/30` against `bg-sidebar`); remove the Projects section from `ProjectChatHistory` and the project `<Select>` from the chat header (new chats start with no project or inherit the current project when opened from a project page). Keep `onPickProject` only if another entry point needs it. Update `tests/components/project-chat.test.tsx` and `tests/components/project-chat-panel.test.tsx`.


## 19. `PageHeader` fixed height and vertical centering

**Problem:** `components/shell/page-header.tsx:25-56` (`data-slot="page-header"`) uses `flex ... items-center gap-x-3 gap-y-1.5 px-5 pb-3` inside a `border-b border-border` div — no top padding, 12px bottom padding, so content is not vertically centered and the divider sits unevenly relative to the header row.

**Solution idea:** give the outer `data-slot="page-header"` a fixed desktop height (e.g. `h-14` / 56px; or `min-h-14` for very long titles), `flex items-center border-b border-border`, and put the inner `max-w-page`/`w-full` box as `flex h-full items-center justify-between gap-3 px-5` with no vertical padding. For `singleRow`, keep the md-nowrap rule inside this fixed-height box. Update `tests/components/page-frame.test.tsx` and `tests/components/wiki-page-header.test.tsx` to assert the fixed height and `items-center`.

---

## 20. "Save view" modal clips the form (and audit similar dialogs)

**Problem:** `components/ui/dialog.tsx:25-31` makes `DialogContent` a `flex flex-col gap-4 overflow-y-auto` scroll container. `DialogHeader` (`:52-60`) uses `-mb-4` plus a 20px solid shadow, and `DialogFooter` (`:62-68`) uses `-mt-4` plus a 20px shadow — both calibrated to `gap-4` between direct children of `DialogContent`. In `app/w/[ws]/p/[key]/backlog/backlog-view-dialogs.tsx:34` and `app/w/[ws]/p/[key]/board/board-client.tsx:499`, the header, body and footer are wrapped in a nested `<form className="flex flex-col gap-3">`: `gap-3` (12px) plus the `-mb-4`/`-mt-4` negative margins and 20px shadows pull the header/footer over the "View name" label/input, so only part of the input is visible.

**Similar cases to audit:** every dialog where `<form>` wraps `DialogHeader` + body + `DialogFooter` with a gap other than `gap-4`:
- `app/w/[ws]/p/[key]/backlog/backlog-view-dialogs.tsx:34` (`gap-3`) — reported broken
- `app/w/[ws]/p/[key]/board/board-client.tsx:499` (`gap-3`) — same Save view dialog
- `components/settings/invite-dialog.tsx:82` (`grid gap-3`) — Enter-submit form added in Phase 1
- `app/w/[ws]/p/[key]/settings/ticket-templates-client.tsx:369,529` (`grid gap-3`)
- `app/w/[ws]/wiki/[space]/[pageId]/edit/editor-dialogs.tsx:102` (`flex flex-col gap-4`, aligned)
- `components/shell/create-page-dialog.tsx:64` (`flex flex-col gap-4`, aligned)
- `app/w/[ws]/wiki/[space]/space-overview-client.tsx:194` (`flex min-w-0 flex-col gap-4`, aligned)
- `components/shell/create-page-dialog.tsx`, `components/board/start-sprint-dialog.tsx:128` (header outside form, aligned)

**Solution idea:** make forms that wrap header + body + footer use `className="contents"` so header/body/footer become direct flex children of `DialogContent` with its `gap-4`, keeping native form Enter submission and sticky header/footer behaviour. Verify in a browser at desktop size that the full Save view form (title, label, input, footer button) is visible with no overlap, and audit the other dialogs in the list above with a screenshot/component check (assert no element overlap via bounding boxes). If `contents` breaks sticky positioning in any browser, the fallback is to remove the negative margins from `DialogHeader`/`DialogFooter` and give them their own vertical padding instead.

## 21. Project name maximum of 15 characters

**Problem:** `lib/projects/schemas.ts:17` `createProjectSchema.name` and `:139`/`:156` update/template name schemas allow up to 120 characters; `db/schema/projects.ts:31` is unbounded `text("name")`; create/edit form inputs have no `maxLength` matching a short limit. Existing seed rows such as `Demo Project` (`db/seed.ts:120`) and longer generated/demo names exceed 15 characters, so enforcing the limit without updating fixtures would break seeding and existing tests.

**Solution idea:**
- Set `name: z.string().trim().min(1).max(15)` in the project create/update schemas (and check the project-template schemas that also name projects).
- Add `maxLength={15}` to project name inputs in `app/w/[ws]/p/[key]/settings/project-settings-client.tsx`, `components/shell/create-page-dialog.tsx` (project create dialog), `app/w/[ws]/projects/projects-client.tsx`, and any project-template form.
- Add an additive custom migration with `CHECK (char_length(trim(name)) <= 15)` on `projects`, plus a constraint test that tries to insert a 16-char name with raw SQL (`tests/tickets/db-low-hardening.test.ts` pattern) and updates `db/migrations/meta/_journal.json` + snapshot via drizzle-kit. Do not edit historical migrations.
- Shorten seeded project names in `db/seed.ts`, `db/seed-vega.ts`, `lib/mock/data/*`, and test factories/fixtures so every project name is ≤15 characters; update assertions that expect the old names (`README.md`, `docs/user-guide.md`, e2e specs, screenshot fixtures if needed).
- Add schema/action tests for 15 vs 16 characters.

## 22. Clean Docker volumes before starting

**Problem:** the local Compose stack (`jira-wiki`) keeps named volumes for Postgres, RustFS and Mailpit; old data from previous builds (long project names, stale workspaces, attachments) can survive a redeploy and violate the new 15-character constraint or hide fresh-seed behaviour.

**Solution idea:** before starting the new stack, remove all volumes for this project with `docker compose -p jira-wiki --env-file .env.production -f docker/docker-compose.yml ... down -v --remove-orphans` and confirm with `docker volume ls` that no `jira-wiki*` volumes remain (only remove volumes belonging to this project). Then start Postgres/RustFS/Mailpit fresh, run `pnpm migrate`, `pnpm seed` (or `pnpm seed:base`), and rebuild/redeploy the app. Note: this is destructive — confirm before running against a real deployment; never delete unrelated Docker volumes.

## Decisions (finalized)

1. **#4 Project header count:** use the active sidebar item's badge/count where present (e.g. triage count, incomplete sprint); no count otherwise.
2. **#6 Docked ticket:** keep commenting and a Watch toggle icon without the watcher count; all field sections become read-only details.
3. **#13 Inline-create rows:** convert Workflows, Statuses, Types and Labels to button + modal; leave simple single-field add forms inline.
4. **#16 Editor delete:** archive the page via the existing `archivePageAction` with confirmation (no hard delete).
5. **#18 AI chat project:** new chat has no project on `/w/[ws]/chat`, but inherits the current project when opened from a project's **Ask AI** button.
