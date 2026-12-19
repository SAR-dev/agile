# Shell navigation rework: problems and proposed solutions

Branch: `develop` at `2b41747`, plus the patch `sidenav-items-6-and-11.patch` (one commit, sections 1 and 4). Scope: the app shell (rail, secondary sidebar, top bar), the Home and Reports pages, the user menu, the Wiki landing pages, and a blank-page bug on wiki pages.

Terms used below:

- **Rail**: the narrow first sidenav (workspace tile, Home, Projects, Wiki, Notifications, Search, Settings, workspace switcher, account).
- **Sidebar**: the second sidenav, which changes with the current area.

Sections 0, 1, 2, 3, 4, 5, 6 and 9 are implemented (sections 0, 2, 3, 5, 6 and 9 in `develop`; sections 1 and 4 in the patch). Everything else is not. Section 12 lists the decisions still open.

---

## 0. Workspace switcher at the bottom of the rail (implemented)

**Problem.** The only way to reach the workspace list (`/w`) was a "Workspaces" building icon at the top of the rail, next to the workspace tile, where it reads as a second workspace tile.

**Solution (done).**

- The rail item `workspaces` in `railItems()` (`components/shell/nav-items.ts`) is now built by `workspaceSwitcher(t)`: `ArrowLeftRight` icon, label "Switch workspace" (`nav.switchWorkspace`), href `/w`, flagged `bottom: true`. It is the last item in every rail, including the admin rail and the rail of a user with no workspace.
- `Rail` (`components/shell/app-shell.tsx`) renders `bottom` items under the flex spacer, above the account avatar, with the same 34px button style as the other rail items.
- New label in `messages/en.json` and `messages/ja.json`; `docs/user-guide.md` updated; new case in `tests/shell/nav-items.test.ts`.
- It is a plain link to the workspace list page, not a popover. A dropdown of workspaces would need a shell action that loads the list (Q14).
- Interaction with other sections: section 5 keeps it pinned at the bottom of the screen with the avatar; section 10 (Q10) removes the avatar but leaves the switcher.

---

## 1. Change the workspace icon in the rail (implemented)

**Problem.** The tile at the top of the rail shows the workspace's first two letters on a primary-colour square (`Rail` in `components/shell/app-shell.tsx`, initials come from `workspace-shell.tsx` / `app/w/[ws]/layout.tsx`). The same fake tile is drawn on Settings → General under the heading "Workspace icon", but there is no way to change it. The `workspaces.icon_key` column already exists and is loaded by `lib/workspaces/service.ts`, but nothing renders or edits it.

**Solution (depends on Q1).** Replace the initials tile with a real icon:

- _Option A, glyph only:_ a fixed icon (for example `Building2` or `LayoutGrid`) in the same 34px rail button style as the other items.
- _Option B, per-workspace icon:_ reuse the project icon system (uploaded image, preset glyph, or initials fallback) on `workspaces.icon_key`, and add an icon picker to Settings → General. The project icon picker and `ProjectIcon` can be generalised for this, so no new schema is needed.

In both cases the tile keeps `aria-label` = workspace name and links to the workspace home.

**Done (option B, Q1 default).**

- `WorkspaceIcon` (`components/workspaces/workspace-icon.tsx`) renders `workspaces.icon_key` (`preset:<name>`, the same 24 presets as project icons) or the name's initials on the primary colour. `Rail` uses it for the tile; `ShellWorkspace` gained `iconKey`, passed by `app/w/[ws]/layout.tsx` and `app/account/layout.tsx`.
- Settings → General: the fake tile is replaced by a live preview, the project `IconPresetGrid` and a "Use initials" button (owners only; members see the preview). The form saves name and icon together and refreshes the layout.
- `updateWorkspaceSchema` accepts only a known preset or `null`, so no free text reaches the column. No schema change.
- The hint under "Workspace icon" now says it is shown at the top of the navigation rail (it used to claim the switcher and invites).
- **Not built:** uploaded images (needs a new upload route and storage rules like project icons). The workspace list (`/w`) and Account → Workspaces still show initials.

---

## 2. Top bar shows `Workspace › Project`

**Problem.** `Topbar` renders every breadcrumb part and the first part is always the workspace name (every page passes `[workspace.name, ...]` to `ShellBreadcrumb`, about 110 call sites). The workspace is already visible in the rail, so the first crumb is redundant.

**Solution.** Do it once in `WorkspaceShell` instead of editing every page: when a workspace slug is present and the first crumb equals the workspace name, drop it before passing the breadcrumb to `Topbar`. The default breadcrumb state (`[workspace.name]`) then renders as an empty trail rather than a duplicate name. Account and admin shells have no workspace slug, so their breadcrumbs are left alone.

Side effects:

- The top-left workspace link goes away. The rail tile already links to the workspace home.
- The per-crumb project icon logic stays, because the project crumb becomes the first crumb.
- Unit and e2e tests that assert the breadcrumb text need updating.

---

## 3. Project sidebar header

**Problems.** On `/w/<ws>/p/<KEY>` the top of the sidebar is the project switcher (`components/shell/project-switcher.tsx`):

1. The icon is drawn at `size-4` inside a `px-1.5` button with `text-base font-semibold` text. The nav rows below use `px-2.5`, `h-[30px]` and `text-sm`. The result is an icon that sits at a different x position and looks a different size from the nav icons (it is also a rounded-square avatar with 9px initials, unlike the line icons).
2. It is a dropdown that switches project. You do not want that.
3. It shows the project key next to the name. You do not want that either.

**Solution.**

- Replace the switcher with a static header row: project icon plus project name only, using the same row metrics as nav items (`h-[30px]`, `px-2.5`, `gap-2`, 16px icon, same text size). The name is not a link and not a button.
- Remove the key from the header. The key remains in the URL and in the top-bar breadcrumb.
- Remove `ProjectSwitcher`, the `switcherProjects` state in `workspace-shell.tsx`, and the `projects` field the starred action returns only for the switcher, once nothing else uses them.
- Project switching still works through the Projects rail item, the Starred list at the bottom of the sidebar, and the command palette (⌘K). If you would rather keep a way to switch, tell me (Q5).
- The mobile menu bar already shows the current page rather than the project name, so it is unaffected.

---

## 4. Notifications, Search and Home show "Home / Reports / Projects" in the sidebar (implemented)

**Problem.** `sidebarFor()` in `components/shell/nav-items.ts` has one fallback branch for every section it does not special-case. Home, Dashboard, Reports, Projects, Search and Notifications all land there and get the same three-item sidebar (Home, Reports, Projects), titled with the workspace name. For Notifications and Search that list is unrelated to the page, and it duplicates rail items (Home, Projects).

**Solution.** Give each area its own sidebar, or none, and delete the shared fallback:

| Area          | Sidebar                                                                               |
| ------------- | ------------------------------------------------------------------------------------- |
| Home          | Home views with count / red dot (section 7)                                           |
| Reports       | Report list (sections 6 and 7)                                                        |
| Projects      | Decision needed (Q4): none, or a list such as All / Starred / Archived                |
| Notifications | Decision needed (Q3): none, or filters (All, Unread, Mentions, Assigned…) with counts |
| Search        | Decision needed (Q3): none, or Saved views / Recent                                   |

An area with no sidebar collapses the sidebar column entirely (`AppShell` already treats `sidebar` as optional), so the page gets the full width. The mobile menu hides with it.

**Done (Q3 and Q4 defaults).**

- `sidebarFor()` returns `null` for Home, Dashboard, Reports, Projects and Search; the shared fallback is deleted. `WorkspaceShell` then renders no sidebar and no `MobileNav`, and `AppShell` omits the sidebar column.
- **Interim state:** Home and Reports have no sidebar until section 7 gives them their view lists. The old three-item list is gone for both.
- Notifications has its own sidebar (`components/shell/notification-nav-items.ts`): All, Unread, Mentions, Snoozed, Archived, linking to `?filter=<id>` (All has no parameter). The in-page tabs on the inbox are removed; `NotificationsClient` reads the filter with `useSearchParams` (wrapped in `Suspense` in the page), so filters are linkable and back/forward works.
- Counts: Unread, Mentions and Snoozed show a pill (zero shows none); All and Archived have none. They come from a new `notificationCountsAction` (one aggregate query, `filterCounts` in `lib/notifications/service.ts`, same visibility rules as the lists). The shell loads them only on the Notifications area and refreshes them with the bell: SSE push, the 60 s poll, and a new `notifications:changed` window event that the inbox fires after mark-read, snooze and archive (this also makes the bell update at once instead of on the next poll).
- "Assigned" is not a filter: the inbox has no assigned-only view today.

---

## 5. Rail and sidebar do not stick to the top

**Problem.** `AppShell` is `flex min-h-screen`, and the rail and sidebar are ordinary flex children with bottom-pinned content (`mt-auto` on the sidebar footer, a `flex-1` spacer on the rail). They stretch to the height of the page, so when the page scrolls they scroll away with it. A tall page also pushes Project settings and the account avatar far below the fold.

**Solution.**

- Wrap the rail and the sidebar each in a `sticky top-0 h-dvh self-start` container. The sidebar gets `overflow-y-auto` so a long list scrolls inside itself rather than the page.
- With a viewport-height container, the existing `mt-auto` footer (Project settings) and the rail's account button stay pinned at the bottom of the screen.
- Update `ShellSkeleton` with the same wrappers so loading does not jump.
- Under `md` nothing changes: the sidebar is hidden and the mobile menu is used.
- The top bar is not sticky today. I will leave it unless you want it (Q7).

---

## 6. Add a Reports item to the rail

**Problem.** Reports is reachable only through the Home sidebar fallback and the project "Insights" group. Opening `/w/<ws>/reports` highlights nothing in the rail, which breaks the "every section has one active rail item" rule stated in `railItems()`.

**Solution.**

- Add `Reports` (`BarChart3`) to `railItems()` between Projects and Wiki (position is Q6), active when `section === "reports"`.
- Reports gets its own sidebar (section 7), so the fallback branch in section 4 no longer has to serve it.
- Add the item to the command palette and go-chords if it is not there already (to check).
- The project sidebar's "Reports" link (`/reports?project=KEY`) stays. It leaves the project sidebar for the workspace Reports area with that project preselected. Say so if you would rather it keep the project sidebar visible.

---

## 7. Home and Reports are too crowded

**Problem.**

- **Home** renders nine cards on one scrolling page: Assigned to me, Watching, Mentions and replies, Active sprints, Recently viewed, Starred, Recent wiki updates, Activity, Saved views. It also loads the data for all of them on every visit.
- **Reports** renders nine analytics sections one after another (Aging WIP, Cycle and lead time, Throughput, Created vs resolved, Time in status with longest waits, Workload, Sprint commitment, Estimate accuracy), each with a chart or table.

**Solution.** Turn each page into "one view at a time", with the view list in the sidebar.

**Home sidebar (default view: Assigned to me):**

| Item                                           | Indicator                                                 |
| ---------------------------------------------- | --------------------------------------------------------- |
| Assigned to me                                 | count of open issues                                      |
| Watching                                       | count of open issues                                      |
| Mentions and replies                           | red dot when there are unread ones (count on hover/title) |
| Active sprints                                 | count                                                     |
| Recent (viewed issues and pages, wiki updates) | none                                                      |
| Starred                                        | count                                                     |
| Activity                                       | none                                                      |
| Saved views                                    | count                                                     |

**Reports sidebar (default view: Aging WIP), grouped:**

- Flow: Aging WIP, Cycle and lead time, Time in status, Created vs resolved, Throughput
- Team: Workload
- Planning: Sprint commitment, Estimate accuracy

Report counts are mostly meaningless, so I propose no numbers there. A red dot is possible only if a report has something that needs attention (Q2).

How it works:

- The view is selected by a path segment or query parameter (`?view=watching`, `?view=aging`), so every view is linkable and back/forward works. `sectionFromPath` and `FrameSection` get the new sub-sections for active highlighting.
- A page fetches only the data for the selected view. That is a performance win for Home.
- The Reports filter bar (project, type, assignee, date range) stays at the top of the content and is kept in the query string, so switching report keeps the filters.
- Sidebar counts load in the shell after first paint with one lightweight server action, the same pattern the shell already uses for `projectNavAction` and the starred list. The mock API is read-only fixture data for pages, so it needs no change unless you want Home counts in the demo fixtures.
- Mobile: the same list appears in the dropdown menu.

---

## 8. Sign-out button in the top bar becomes a user menu

**Problem.** The top bar ends with a text "Sign out" button (`components/shell/sign-out-button.tsx`). There is no visible way to reach your profile from the top bar. The only link to it is the small avatar at the bottom of the rail, which is easy to miss and is out of sight whenever the page is tall (see section 5).

**Solution.**

- Replace `SignOutButton` with a `UserMenu`: a round avatar button (the user's picture, or initials fallback, via the existing `UserAvatar`) at the right end of the top bar, after the notification bell.
- It opens a dropdown (the existing `DropdownMenu` component) with:
  1. a header showing the user's name (and email, if I pass it through from the layout, which already loads the user);
  2. **Profile** → `/account/profile`;
  3. **Account settings** → see Q9 for the exact target;
  4. a divider, then **Log out**, which keeps the current behaviour: `POST /api/auth/logout`, then go to `/login`.
- The avatar button gets `aria-label` and `aria-haspopup="menu"`, and the menu is keyboard-navigable (Radix handles this).
- Guests and signed-out account pages keep hiding it (`signedIn` is already a prop).
- The rail's avatar at the bottom would now duplicate this. I propose removing it from the rail (Q10). The `accountActive` highlight goes with it, since the account area already has its own sidebar.
- New labels ("Profile", "Account settings", "Log out") in `en.json` and `ja.json`. The existing key is "Sign out"; I will use whichever wording you prefer (you wrote "logout").

---

## 9. "‹ Workspace" item at the top of the Settings sidebar

**Problem.** In `sidebarFor()` the settings branch starts with a "Workspace" item with a back arrow (`id: "workspace"`, label `nav.backToWorkspace`) that links to the workspace home. The rail already has Home, and the Settings rail item is highlighted, so the extra back link is clutter.

**Solution.** Delete that item from the settings sidebar. The list then starts at General. Also remove its now-unused `workspace` handling in the settings branch and in `settingsNavFromPath` if it has any, and delete the `backToWorkspace` strings if nothing else uses them (the Account area and the mobile menu read the same items, so they update automatically). Check e2e specs that click "Workspace" in settings.

---

## 10. Wiki: hard to tell where to click to open a space or page

**What is wrong today.**

1. **Space cards (Wiki home).** The card looks like a clickable tile (hover border) but clicking its name or body does nothing. The only thing that opens the space is a small arrow icon in the corner (`SpaceCard`, `onOpen`), right next to a similar-looking star icon that stars it.
2. **Page cards.** The whole card highlights on hover, but only the title text is a button (`PageCard`). Clicking the excerpt, author or date does nothing.
3. **They are not links.** Both use `<button onClick={router.push(...)}>`, so there is no URL on hover, no middle-click / Ctrl-click to open in a new tab, and no "open link" in the context menu.
4. **The sidebar does not help.** The wiki sidebar has only "All spaces" and, inside a space, a single item labelled with the raw space key (for example `ENG`). On the Wiki home it gives no list of spaces to click.
5. **Space overview shows pages in three places:** a page tree in a left column (hidden under 1024px wide), a "Top-level pages" grid, and a "Recently updated" grid. The same page often appears twice as identical cards, and nothing says which is the main list.
6. Section headings are tiny uppercase 11px text, so the structure is hard to scan.

**Solution.**

- **Real links.** Cards render as a single anchor (`next/link`) using the stretched-link pattern: the title is the link and covers the whole card, with a pointer cursor, a visible focus ring and an "Open" chevron on the right that is purely decorative. The star button sits above the link layer and still works. Whole-card click, new-tab and URL preview all work.
- **Wiki sidebar lists all spaces (confirmed).** On `/w/<ws>/wiki` the second sidenav shows "All spaces" followed by every space the user can see, starred ones first, each by name with the key as secondary text and the current one highlighted. The same list stays in the sidebar inside a space, with the space's page tree under the current space (see Q11). Space data comes from the same shell action that already loads starred spaces, extended to return all visible spaces. It is loaded once and cached like the project nav data, so moving between wiki pages does not refetch.
- **One pages list in a space.** Keep a single "Pages" area (top-level pages) and keep "Recently updated" only as a short strip with a different look (compact rows, not cards), so the two are no longer the same card twice.
- **Clearer headings.** Section titles use the normal heading size and case.
- Page view: the top-bar breadcrumb is `Wiki › Space › Page` (the workspace crumb is dropped per section 2), and each part is a link.

---

## 11. Opening a wiki page shows a blank white page

**Problem (as reported).** Clicking a page from the Wiki (from the space overview or the Wiki home) opens a blank white page instead of the page content. The cause has not been investigated yet; this entry only records the problem.

**To do when we get to it.**

- Reproduce it on `/w/<ws>/wiki/<SPACE>/<pageId>` and find out whether the page is blank because of a server error, a client-side crash, or content that renders but is invisible.
- Fix the cause, and make sure a failure on this route shows the normal error page with a retry option rather than a blank screen.
- Add an e2e check that opens a page from the space overview and asserts that the title and body are visible.

**Details that would help (Q13).** Does it happen for every page or only some, and for every space? Is there any text, error code or browser-console message? Does it happen on first click only or also on reload?

---

## Files expected to change

- `components/shell/app-shell.tsx` (sticky wrappers, topbar, rail tile, sidebar header)
- `components/shell/shell-skeleton.tsx`
- `components/shell/workspace-shell.tsx` (breadcrumb strip, remove switcher state, home/report counts)
- `components/shell/nav-items.ts` and `shell-nav.ts` (rail Reports item, per-area sidebars, new sub-sections)
- `components/shell/project-switcher.tsx` (deleted)
- `components/shell/sign-out-button.tsx` replaced by `components/shell/user-menu.tsx`; `app/w/[ws]/layout.tsx` passes the user's email
- `components/wiki/space-card.tsx`, `components/wiki/page-card.tsx`, `app/w/[ws]/wiki/wiki-home-client.tsx`, `app/w/[ws]/wiki/[space]/space-overview-client.tsx` (links, single pages list)
- wiki branch of `sidebarFor()` and the starred/spaces shell action (spaces list, page tree)
- `components/shell/mobile-nav.tsx` (hide when there is no sidebar)
- `app/w/[ws]/page.tsx` and `app/w/[ws]/reports/page.tsx` (one view at a time)
- `app/actions/project-nav.ts` or a new `home-nav` action (counts)
- `messages/en.json` and `messages/ja.json` (new labels)
- Workspace settings page and form, only if Q1 is option B
- Unit and e2e tests that assert breadcrumbs, sidebar content or Home cards

## Suggested order

1. Sections 5, 2, 3, 6 and 9: small, independent, low risk.
2. Section 4: per-area sidebars (done).
3. Section 11 (blank wiki page) first among the larger items, since it blocks the wiki changes; then sections 8, 9 and 10: user menu, settings back link, wiki links and sidebar.
4. Section 7: Home and Reports views, the largest piece.
5. Section 1 (done, presets only).

## Work items

| #   | Item                                                   | Section | Status                                   | Depends on                      |
| --- | ------------------------------------------------------ | ------- | ---------------------------------------- | ------------------------------- |
| 0   | Workspace switcher at the bottom of the rail           | 0       | Done, committed                          | Q14 only if a popover is wanted |
| 1   | Rail and sidebar stick to the top                      | 5       | Done, committed                          | Q7 for the top bar              |
| 2   | Top bar drops the redundant workspace crumb            | 2       | Done, committed                          | none                            |
| 3   | Static project header, remove `ProjectSwitcher`        | 3       | Done, committed                          | Q5                              |
| 4   | Reports item in the rail                               | 6       | Done, committed                          | Q6                              |
| 5   | Remove "Workspace" back link from Settings sidebar     | 9       | Done, committed                          | none                            |
| 6   | Per-area sidebars, delete shared fallback              | 4       | Done, in patch                           | Q3, Q4 (defaults taken)         |
| 7   | Blank white wiki page: reproduce and fix               | 11      | To do                                    | Q13                             |
| 8   | User menu replaces sign-out button, drop rail avatar   | 8       | To do                                    | Q9, Q10                         |
| 9   | Wiki cards as links, spaces in sidebar, one pages list | 10      | To do                                    | Q11, item 7                     |
| 10  | Home and Reports one view at a time                    | 7       | To do                                    | Q2, Q8 (item 6 is done)         |
| 11  | Workspace icon instead of initials tile                | 1       | Done, in patch (presets only, no upload) | Q1 (default B taken)            |

## 12. Decisions needed

**Q1. Workspace icon.** Option A (a fixed glyph) or option B (per-workspace icon you can upload or pick in Settings → General, falling back to initials)? B is more work. _My default: B._ **Decided: B, default taken.** Presets and initials are built; image upload is open if you want it.

**Q2. Reports sidebar.** No counts, as proposed, or do you want a red dot on specific reports (for example Aging WIP when items are stale)? _My default: no indicators._

**Q3. Notifications and Search sidebars.** Give them none (full-width page), or a list? Notifications could list All, Unread, Mentions, Assigned with counts. Search could list Saved views and Recent. _My default: Notifications gets the filter list with counts, Search gets none._ **Decided: default taken.**

**Q4. Projects page sidebar.** None, or All / Starred / Archived? _My default: none._ **Decided: default taken (none).**

**Q5. Project switching.** OK to rely on the Projects rail item, the Starred list and ⌘K once the dropdown is gone? _My default: yes._

**Q6. Rail position of Reports.** Between Projects and Wiki, or after Wiki? _My default: between Projects and Wiki._

**Q7. Top bar.** Should it also stay fixed at the top when the page scrolls? _My default: yes, since the rail and sidebar will be fixed anyway._

**Q8. Home views.** Is the eight-item Home list right, or do you want some merged (for example Assigned and Watching in one "My work" view)? _My default: as listed above._

**Q9. "Account settings" target.** The account area has four pages: Profile, Security, Workspaces, Notifications. Should "Account settings" open Security (the first settings-type page), or the account area's landing page with its sidebar? _My default: Security (`/account/security`)._

**Q10. Avatar in the rail.** Once the user menu is in the top bar, remove the avatar from the bottom of the rail so the two do not duplicate? _My default: remove it._

**Q11. Wiki page tree.** Move the page tree from the left column inside a space page into the secondary sidebar, so it is always visible while you read pages? _My default: yes._

**Q12. Wiki sidebar spaces.** Decided: list all spaces you can see, starred first (you asked for this on `/w/demo/wiki`). Nothing further needed.

**Q13. Blank wiki page details.** See section 11: which page(s), and any error text or console message you can share? _No default; I can reproduce it myself if you prefer to skip this._

**Q14. Workspace switcher as a popover.** Keep the switcher as a link to `/w` (done), or open a dropdown listing your workspaces with the current one marked? A dropdown needs one new shell action to load the list. _My default: keep the link._

## Implementation notes for the done items

- Section 5: rail, sidebar and top bar are sticky (`h-dvh` wrappers, Q7 default taken); `ShellSkeleton` mirrors them.
- Section 2: `WorkspaceShell` strips a leading crumb equal to the workspace name; account/admin shells keep a linked first crumb.
- Section 3: static header (icon and name, no key). The name comes from a new `names` map in `starredNavAction`, which replaces its `projects` field; `ProjectSwitcher` and `nav.switchProject` are deleted. Q5 default taken.
- Section 6: Reports sits between Projects and Wiki (Q6 default); the palette has a new "Go to reports" entry without a chord (`G R` is Roadmap).
- Section 9: back link and `nav.backToWorkspace` removed; e2e checks updated for sections 2 and 3.
- Section 4: Home, Dashboard, Reports, Projects and Search return no sidebar (`sidebarFor()` returns `null`); Notifications has the filter sidebar with counts (Q3, Q4 defaults taken). `nav-items.ts` was split (`notification-nav-items.ts`) to stay under the 300-line ratchet. `e2e/notifications.spec.ts` clicks the sidebar links instead of tabs. The new counts query is untested against a database in this patch's session.
- Section 1: preset glyph or initials from `workspaces.icon_key` (Q1 option B without upload); the schema accepts only a known preset or `null`.
