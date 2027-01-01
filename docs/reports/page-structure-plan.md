# Plan: project settings tabs, one loading skeleton, page structure rules

Status: final, no code yet. Based on `feat/new-nav` (`dbf4794e`) with `nav-fixes.patch` applied.

## What is wrong today

**Project settings** (`app/w/[ws]/p/[key]/settings/page.tsx`)
- There are three tabs (General, Labels, Danger zone), but they only cover the first component.
- Nine more sections are stacked *under* the tabs and stay visible on every tab: workflow, icon, chat name, members, fields, releases, linked spaces, components, ticket templates. Opening "Danger zone" still shows all of them.
- The page loads data for all sections on every visit.

**Loading**
- Signed-in areas have ten different placeholders: the shell skeleton plus separate ones for workspace, account/feedback, admin, notes, chat, meeting form, calendar, person and AI settings.
- Project pages have no `loading.tsx`, so they fall back to the workspace one (four stat cards and rows), which matches none of them.
- The page headers in these placeholders do not match the real `h-14` header, so content jumps. The meeting form placeholder is centred while pages are left-aligned.

**Structure**
- The design skill has a short "Page geometry" note, but no rule for which layout a page uses or what a sidebar contains.
- Widths vary: `max-w-page` (1200px), 1100px (feedback), 984px (space overview), 880px (space settings), `max-w-4xl` (person), `max-w-3xl` (feedback post).
- Several pages build their own frame (feedback, feedback post, person profile) or have a header without `PageBody` (all-pages index).

## 1. Project settings tabs

The tab is kept in the URL (`?tab=members`), so it can be linked, reloaded and reached with Back.

| Tab (`?tab=`) | Contents |
|---|---|
| General (default) | Name, key, description, lead, icon, chat name |
| Members (`members`) | Access restriction, members, access requests, change history |
| Workflow (`workflow`) | Workflow per type, cycle automation, triage |
| Fields (`fields`) | Custom fields |
| Labels & components (`labels`) | Labels, components |
| Releases (`releases`) | Releases |
| Templates (`templates`) | Ticket templates, recurring rules |
| Docs (`docs`) | Linked wiki spaces |
| Danger zone (`danger`) | Archive |

Rules:
- Only the active tab's component renders, and the server loads only its data.
- An unknown `tab` value falls back to General.
- Permissions stay as they are. An archived project shows only Danger zone.
- General and Workflow each get their own Save button. `updateProjectSchema` and `updateSettings` already accept partial input, so `updateProjectSettingsAction` needs no change.
- Switching tabs with unsaved edits asks first. `lib/navigation/leave-guard.ts` does not catch link clicks (only the command palette and shortcuts), so the tab links must intercept the click and show an `AlertDialog`. Also register `setLeaveGuard` and `beforeunload` while a form is dirty.
- The tab row scrolls sideways when the page is narrow (docked ticket).

Work:
1. Add a tab list of links (same look as `Tabs`) and parse `searchParams.tab`.
2. Split `project-settings-client.tsx` into General, Cycle and triage, and Labels.
3. Move data loading into one server component per tab.
4. Point the link in `workflow-editor.tsx` to `?tab=workflow`.
5. Add labels to `en.json` and `ja.json`; update the user guide (both languages).
6. Update the e2e specs that open project settings so they go to the right tab: `workspace-settings-p1`, `project-leads`, `project-roles`, `ticket-templates`, `create-ticket-dialog-permissions`, `access-requests`, `triage`, `lifecycle/project`, `lifecycle/release`, `lifecycle/ticket-status`.

## 2. One loading skeleton

One component, `PageSkeleton` (`components/system/page-skeleton.tsx`), with the same geometry as a real page. Chat and Notes are the only exceptions, because they are column layouts.

```
┌ header  h-14, border-b ─ title bar ─────────── action ┐
└ body    p-5, max-w-page ─ one card with 5 rows ───────┘
```

- Every `loading.tsx` inside the shell renders `PageSkeleton` and nothing else, except Chat and Notes.
- Chat and Notes keep one column-shaped skeleton each, with widths and header heights matching the real page.
- `ShellSkeleton` picks its page area by path: the Chat or Notes skeleton on those routes, `PageSkeleton` everywhere else. A first load and a later navigation then look the same.
- The sidebar placeholder gets the same header height as the real sidebar (section 3).
- Delete the other per-page variants, including `MeetingFormSkeleton` and the custom files for calendar, person and AI settings.
- Client-side waits inside a page that is already on screen (charts, editor, ticket panel, page tree) keep a plain `Skeleton` block of the final size. They never draw a second page layout.
- Public pages (login, invite, docs, landing) are outside the shell and stay as they are.
- Add a test that fails when a `loading.tsx` under a shell area does not use `PageSkeleton`, with Chat and Notes on its allow-list.

The project sidebar adds Triage and Docs after a second request, so items shift after the page appears. Show placeholder rows for the item list until that request answers (later visits use the cache).

## 3. Page structure rules (to add to the design skill)

### Frame

```
top bar 44px
rail │ sidebar        │ page header   h-14  ─┐ same line
     │ sidebar header │ tabs or toolbar      │
     │   h-14        ─┘ page body           │
     │ items          │
```

### Sidebar

1. Order: header, items (grouped), optional extra block (page tree), footer.
2. The header is always `h-14` with a bottom border, level with the page header. It shows the area title; in a project, the sprint progress, or "Project" when no sprint is active.
3. Items are 30px, each with an icon. The active item is solid primary.
4. The sidebar holds places to go. Filters belong in the page toolbar. Facets of one page are tabs. Existing `?view=` lists (Home, Reports, Notifications) count as places.
5. Some areas have no sidebar, and stay that way: Projects, Day plan, Meetings, Search and people profiles. The skill lists them by name; a new area without a sidebar is added to that list.

### Page body

Every page is `ShellBreadcrumb` → `PageHeader` → optional tabs or toolbar → `PageBody`.

| Page type | Width | Used for |
|---|---|---|
| Standard | `max-w-page` | Overview, lists, home, admin |
| Data | `wide` | Board, backlog, tickets, roadmap, calendar, reports |
| Settings and forms | `max-w-page`, section cards `max-w-2xl` | All settings, account, create and edit forms |
| Reading | Own frame (`WikiPageFrame`, ticket detail) | Wiki page and editor, ticket |
| Full height | Fills the viewport | Chat, notes |

- Only Reading and Full height pages may skip `PageHeader` or `PageBody`.
- No page sets its own max width or `mx-auto` outside these types.
- Header actions sit on the right; one primary action at most.
- A page with tabs keeps the title fixed and changes only the body.

### Work

1. Write these rules into `.claude/skills/design-system/SKILL.md`, replacing "Page geometry" and the older "put the content in its own `p-5` wrapper" line, which contradicts it.
2. Show each page type on `/showcase` (extend `app/showcase/page-frame-demos.tsx`).
3. Give every sidebar the shared `h-14` header.
4. Move the exceptions onto the rules: feedback, feedback post, person profile, all-pages index, space overview, space settings. All of them take the standard 1200px width; settings cards inside stay `max-w-2xl`.
5. Add a test that fails when neither a `page.tsx` nor the client component it renders uses `PageHeader`, with an allow-list for Reading, Full height and redirect-only pages.

## Order

| Phase | Content | Why this order |
|---|---|---|
| 1 | Design skill rules and `/showcase` | Later phases follow them |
| 2 | `PageSkeleton` everywhere | Small, visible improvement |
| 3 | Project settings tabs | Self-contained |
| 4 | Sidebar headers and exception pages | Touches the most pages |

Each phase is one patch.

## Handover notes

### Before starting
- Work on `feat/new-nav`. `nav-fixes.patch` must be applied first, and this file saved as `docs/reports/page-structure-plan.md`.
- Read `CLAUDE.md` and the `design-system`, `project-conventions` and `testing` skills.

### How to work
- Do one phase at a time and deliver it as one patch. Do not start the next phase unasked.
- Run `pnpm biome ci .`, `pnpm tsc --noEmit` and the tests you add or change. The owner runs the full suite and e2e.
- Every visible string goes in both `messages/en.json` and `messages/ja.json`.
- When you edit an English doc that has a copy in `docs/ja/`, update the copy and run `pnpm docs:stamp`. The command also re-stamps `docs/ja/architecture/09-search-navigation-ui.md`, which is already out of date: revert that file.

### Test failures already on the branch
- `tests/shell/nav-items.test.ts`: three tests expect "Projects" to be active inside a project.
- `tests/components/project-card.test.tsx`: the sprint dot test depends on today's date.
- `tests/docs/translations.test.ts`: the architecture file above.
- `tests/components/workspace-shell-docs.test.tsx` was changed by `nav-fixes.patch` and has not been re-run.

### Done when
| Phase | Check |
|---|---|
| 1 | The skill has the frame, sidebar and page-type rules with no conflicting lines; `/showcase` shows each type |
| 2 | A first load and a navigation show the same placeholder, and the header does not move when content arrives |
| 3 | Each tab shows only its own sections, survives reload and Back, and warns about unsaved edits |
| 4 | Every sidebar header lines up with the page header; only allow-listed pages skip `PageHeader` |

## Decisions (2027-01-02)

1. Project settings use tabs, not sidebar sub-pages.
2. Chat and Notes keep column-shaped skeletons.
3. Areas without a sidebar stay without one.
4. Wiki space settings, space overview and feedback move to the standard width.
