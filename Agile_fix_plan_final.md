# Agile: final fix plan

`SAR-dev/agile`, branch `feat/experimental` at `55ff3533`, 28 December 2026

## Decisions

| Topic | Decision |
| --- | --- |
| Existing data | Development phase. No backfill or migration; reset the database. |
| Old URLs | No redirect from `/reports?project=KEY`. |
| Project | Key `SRCN`, name `SRCTREEWIN`. |
| Seed names | Faker with a fixed seed. Rewrite both `assignee` and `reporter`. |
| Deactivated user picked by hand | Return an error. |
| Deactivated user picked indirectly | Carry on without assigning them (see Phase 3). |
| Custom query | Remove it. Use plain text search and the Filters panel. |
| Rail and project sidebar | Rail pages show everything. Project sidebar pages show only that project, offer nothing to pick another, and have a button to the rail page. |
| Reports | Add a project page and keep the workspace report. The project page keeps the type, assignee and date filters. |
| Project Docs | Keep one set of wiki pages under `/wiki`. The sidebar follows the space: a space linked to a project shows that project's sidebar, also when opened from the rail Wiki. |
| Rail Docs (help guides) | Rename to **Documentation**. |
| Project settings | Project lead and workspace owners only. |
| Wiki linking | Fix both problems. |

## Phases

| Phase | Goal | Items |
| --- | --- | --- |
| 1 | Clean, working seed data | 1, 2 (data) |
| 2 | Access and navigation | 10, 6, 8 |
| 3 | Assignee experience | 2 (code), 3, 4, 5 |
| 4 | Tickets search | 7 |
| 5 | Project Reports page | 9 |
| 6 | Project Docs and wiki linking | 11, sidebar scope, rail label |

Ship each phase as its own pull request, in order. For every phase, run `pnpm biome ci .`, `pnpm tsc --noEmit` and `pnpm vitest run`. Add new text to both `messages/en.json` and `messages/ja.json`, and update the mock API and docs where affected.

## Phase 1: Seed data

- [x] In `scripts/reset-and-seed.sh`, delete the second, unconditional `normalize.ts` call. The missing-CSV branch already handles regeneration.
- [x] Add `@faker-js/faker` as a dev dependency, pinned to an exact version so the seeded names stay stable. Keep it out of `lib/import`.
- [x] Create one shared list of 12 faker people with a fixed seed. Use it in both `curate.ts` and the new seed script.
- [x] In `curate.ts`, map every non-empty reporter to that list, including UUIDs, usernames and email addresses. Pick assignees from the same list.
- [x] In `curate.ts`, produce the `SRCN` key prefix.
- [x] Rewrite only the `ticket key`, `assignee` and `reporter` columns of the committed `import.csv`, using a one-off script. Do not run all of `curateRows` again, as it would change other fields. Keep blank assignees blank.
- [x] In `write-project.ts`, map `SRCN` to the name `SRCTREEWIN`.
- [x] Add a seed script that creates the 12 people as active workspace members, and run it before the import. Their emails must match the importer's derived `name.surname@imported.test` form. Keep them out of `seedBase`.
- [x] Make the importer write the assignee on create and update. A blank or unresolved assignee must stay empty, not fall back to the person running the import.
- [x] On create, add the assignee as a watcher.
- [x] Update import tests and the runbook.
- [ ] Reset the database with `scripts/reset-and-seed.sh`.

**Status (28 December 2026):** implemented. Migrations, both seeds and the import were run on a local Postgres: 1,000 `SRCN` tickets, 652 with an assignee, no deactivated users. The shell script itself was not run, as it needs Docker.

Implementation notes:

- An unresolved assignee adds an `assignee.unresolved` warning. On update, it leaves the current assignee in place.
- Only workspace members can be assigned by the importer.
- `tests/import/jira-rest.test.ts` needs object storage on port 9000 and was not verified.

**Done when:** the script runs on a fresh clone, the project is `SRCN` / `SRCTREEWIN`, the assignee and reporter columns contain only the 12 names (or a blank assignee), and imported tickets show their assignees.

## Phase 2: Access and navigation

- [x] Project settings: return not found unless the user is project lead or workspace owner.
- [x] For everyone else, hide the Settings sidebar item, the Docs page's Manage button and both Manage buttons on the Releases page.
- [x] Collapsed rail: from tablet width up, do not mark **Projects** active when a listed project matches the URL.
- [x] Calendar: add `items-start` to the `TimelineFilters` wrapper.

**Done when:** a member opening the settings URL gets not found, no visible button leads them there, only the current project is highlighted, and the Filters button is button-sized with and without dated tickets.

**Status (28 December 2026):** implemented. On a local dev server, a member got the not-found page for project settings and saw no Manage buttons, while the owner saw both. The rail highlight and the Filters button were not checked in a browser.

Side effect: members can no longer manage labels from project settings.

Three rail tests in `tests/shell/nav-items.test.ts` and `tests/components/rail-projects.test.tsx` already failed before this phase, because they don't expect the Notes entry.

## Phase 3: Assignee experience

### Deactivated users

- [x] Hide them in assignee pickers and filters on the ticket view, board, backlog, tickets and settings pages.
- [x] Filter in the pickers, not in the shared `people` data, which also supplies names for activity history.
- [x] Keep a ticket's current assignee visible.
- [x] Reject a newly chosen deactivated assignee in `validateRefs`.
- [x] Handle indirect assignment as below.

| Path | Behavior when the person is deactivated |
| --- | --- |
| Clone | Create the copy unassigned. |
| Automation: assign | Skip that step, keep the current assignee and run the other actions. |
| Automation: create ticket | Create the ticket unassigned. |
| API triage | Use the next active person in the rotation, or leave unassigned if there is none. |
| Meeting action item to ticket | Already creates it unassigned; keep this. |

- [x] When editing a meeting action item, validate the assignee only if it changed.
- [x] Add tests for each row above.

### Picker improvements

- [x] Add **Assign to me** at the top of the picker, visible while searching and hidden when the ticket is already yours. Cover the create dialog.
- [x] Make it opt-in, so custom "user" fields that reuse `AssigneePicker` don't get it.
- [x] In `option-picker.tsx`, add `gap-1` to the list and `min-h-9 px-2.5 py-1.5` to options.
- [x] In the board filter, show selected assignees as avatars with a name tooltip. Suppress the avatar's native `title` and keep the name as the accessible label.

**Done when:** only active people can be newly assigned, you can assign yourself in one click, and hovering a board avatar shows one tooltip.

**Status (28 December 2026):** implemented. The new tests and the tickets, meetings, automations, components, i18n, search, projects and permissions folders were run; neither the full suite nor a browser check was.

Implementation notes:

- Clone and API triage also treat someone who has left the workspace as unassignable. Triage moves the rotation past skipped people, so turns stay even.
- Meeting action items now show a deactivated assignee, so editing an item no longer clears them.
- The board's avatars are the selected values inside its Filters panel. The chips under the toolbar are unchanged.
- Automation assign actions no longer offer deactivated people. Project lead and component lead pickers are unchanged.
- Saving project settings is still refused while a deactivated person is in the triage rotation; remove their chip first.

## Phase 4: Tickets search

- [x] Turn off `jql` in the tickets `page.tsx` and both calls in `app/actions/tickets.ts`.
- [x] Remove the help popover and the "press Enter" hint. Keep `lib/search/query.ts` for global search.
- [x] Add **Unassigned** to the assignee filter. Handle it in `page-filters.ts`, the filter chips and saved views.
- [x] Add a **Priority** field using the existing `priorities` parameter. Keep the High chip working.
- [x] Fetch the parent list only when the create dialog opens.
- [x] Update the query and page-filter tests.

**Done when:** the box searches plain text, and Filters covers assignee, unassigned and priority, including after saving and reopening a view.

## Phase 5: Project Reports

- [ ] Add `/w/[ws]/p/[key]/reports`, and add `reports` to the project sections and `sectionFromPath`.
- [ ] Enforce project view permission on the new page.
- [ ] Share the report components with the workspace page, with the 8 views as tabs on the project page.
- [ ] Take the project from the URL path and ignore a `project` query parameter.
- [ ] On the project page only, remove the project selector. Keep the type, assignee and date filters.
- [ ] Changing a view or filter, or clearing filters, stays on the project page.
- [ ] Add a **Workspace reports** button that opens `/w/[ws]/reports` on the same view, with no project selected.
- [ ] Point the project sidebar and overview links to the new page.
- [ ] Update tests, both user guides and screenshots.

**Done when:** Reports opens with the project sidebar, nothing on the page can switch to another project, the button opens the workspace report, and the workspace report still covers all projects.

## Phase 6: Project Docs and wiki linking

Project Docs is a view of the wiki, filtered to the spaces linked to the project. The pages are the same wiki pages.

### Project Docs

No new wiki routes. Pages, links, search results and notifications stay at `/w/[ws]/wiki/[space]`.

- [ ] On every `/wiki/[space]` page, show the linked project's sidebar with **Docs** active, if the user can view that project.
- [ ] Otherwise, including unlinked and archived spaces, keep the Wiki sidebar.
- [ ] Resolve the project on the server, so the Wiki sidebar does not flash first. Keep the existing space and page permission checks.
- [ ] When the project sidebar shows, mark that project, not **Wiki**, as active in the rail. Apply the same to the mobile navigation.
- [ ] Offer no list or picker of other spaces in the project sidebar.
- [ ] Add an **All spaces** button, opening `/w/[ws]/wiki`, on the project Docs page and on space pages that show the project sidebar.

### Wiki linking

- [ ] In project settings, offer only spaces that are not linked to any project.
- [ ] Make the server reject linking a space that belongs to another project. To move it, unlink it first.
- [ ] Fire `PROJECT_NAV_CHANGED` after linking or unlinking.

### Rail label

- [ ] Rename the rail's **Docs** item (`/docs`) to **Documentation**, using a new `nav.documentation` key. The project sidebar keeps **Docs** and `nav.docs`. In Japanese, use `ヘルプドキュメント` so the two items differ.

### Tests and docs

- [ ] Test which sidebar shows (linked, unlinked, archived, no project access) and the linking rules.
- [ ] Update the navigation tests, both user guides and screenshots.

**Done when:** every page of a linked space shows its project's sidebar to people who can view the project, other spaces keep the Wiki sidebar, the **All spaces** button opens the Wiki, a space cannot move by accident, the **Docs** menu updates without a page reload, and the rail shows **Documentation**.
