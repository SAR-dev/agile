# Workspace-level meetings: plan

**Status:** proposed, not implemented. This covers both the workspace move and the meetings calendar that sits on top of it.

**Goal.** Move meetings (and the meetings calendar) from projects to the workspace. A meeting belongs to a workspace and may carry an optional project tag. The shell gets a Meetings rail item, and the project sidebar loses its Meetings entry.

## Decisions

1. **Optional project tag.** `meetings.project_id` becomes nullable. The tag is metadata for filtering and for action-item → issue conversion, never an access boundary.
2. **Start fresh.** The migration backfills `workspace_id` from each meeting's project and then archives every existing meeting. No rows are deleted: the old records and their agenda pages stay for audit, hidden from the default list. A follow-up `delete from meetings` can remove them later if wanted.
3. **Navigation.** Meetings becomes a rail item (`/w/<ws>/meetings`) like Projects and Wiki. The project sidebar's Meetings item is removed.

## What exists today

- Schema (`db/schema/meetings.ts`): `meetings.project_id` is `NOT NULL` with `ON DELETE CASCADE`; attendees, action items and reminders hang off `meeting_id`. Index `meetings_project_date_idx`.
- Access (`lib/meetings/access.ts`): every read goes through `meetingById`, which joins the project and checks `issue:view` on it; edits check `issue:edit`; archive is creator, project lead or owner.
- Services (`lib/meetings/*`): list paging, detail read, create/update, agenda page creation/sync, action items, reminders and notifications are all project-scoped, and action-item conversion creates the issue in the meeting's project.
- Routes: `/w/[ws]/p/[key]/meetings`, `/new`, `/[meetingId]`, `/[meetingId]/edit`.
- Integrations: the project calendar, personal iCalendar feed, global search, notifications and emails, webhooks, attachments, the command palette, the mock API and seeds all assume a project.
- Shell: Meetings is a project section (`PROJECT_SECTIONS`, `project-nav-items.ts`).

## Target model

### Schema

```ts
meetings = {
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  // ...unchanged columns
}
```

Indexes: `meetings_workspace_date_idx` on `(workspaceId, meetingDate)`, keep `meetings_project_date_idx` for the project filter. The project FK is recreated with `ON DELETE SET NULL` (dropping a project must not delete workspace meetings).

### Permissions

Add four actions to `Action` in `lib/permissions/can.ts`: `meeting:view`, `meeting:create`, `meeting:edit`, `meeting:manage`. All four are `MEMBER_ALLOWED`; `meeting:view` joins `READ_ACTIONS` so a read-scoped API token can read meetings. Meeting checks must pass **no** `projectId` - the optional tag never narrows visibility:

- view: `assertCan(ctx, "meeting:view", { workspaceId })`
- create/update/action items/agenda relink: `meeting:create` / `meeting:edit`
- archive/restore: creator, workspace owner, or `meeting:manage` on a project tag they lead (keeps today's "creator or project lead" spirit without requiring a project)

The permissions skill and its tests get the new actions in the same change.

### Routes

| Old                                              | New                                   |
| ------------------------------------------------ | ------------------------------------- |
| `/w/<ws>/p/<key>/meetings`                        | `/w/<ws>/meetings`                    |
| `/w/<ws>/p/<key>/meetings/new`                    | `/w/<ws>/meetings/new`                |
| `/w/<ws>/p/<key>/meetings/<id>`                   | `/w/<ws>/meetings/<id>`               |
| `/w/<ws>/p/<key>/meetings/<id>/edit`              | `/w/<ws>/meetings/<id>/edit`           |
| (new)                                            | `/w/<ws>/meetings/calendar`           |

Old URLs redirect to the workspace equivalents (meeting detail keeps the id) so bookmarks do not 404. The project sidebar drops Meetings; the workspace list gets an optional `?project=<KEY>` filter.

### Shell

- `railItems`: add Meetings (`CalendarDays` or `Users`, `active: section === "meetings"`) between Projects and Wiki.
- `PROJECT_SECTIONS`: remove `"meetings"`.
- `sectionFromPath`: `/w/<ws>/meetings...` → `"meetings"`; the project branch no longer handles it.
- `sidebarFor`: no sidebar for Meetings (the page has List | Calendar), or a small one later; return `null` like Home.
- `project-nav-items.ts`: remove the Meetings entry.

## Backend changes

- **`lib/meetings/access.ts`** - `meetingById` selects the meeting by `id + workspace_id`, left-joins the project for the key/name, and returns `{ meeting, projectKey: string | null }`. `assertCanEditMeeting` and `assertCanArchiveMeeting` take the meeting only. `assertNotArchived` unchanged.
- **`lib/meetings/schemas.ts`** - `projectKey` becomes optional on create and list; add an optional project filter to the list; conversion gains an optional `projectKey` (required only when the meeting has no tag).
- **`lib/meetings/list.ts`** - `listMeetings(ctx, workspaceId, opts)` scopes on `meetings.workspaceId`, filters by a project key when given, keeps the upcoming/past split and keyset cursor. `likePattern` moves to `read.ts` (or `lib/search/like.ts`) so the range query can share it.
- **`lib/meetings/read.ts`** - attendees join through `meetings.workspace_id` and workspace memberships; `getMeeting` drops the project-pin option; `MeetingListItemView`/`MeetingDetailView` carry `projectKey: string | null` and `projectName: string | null`; `listMeetingsInRange` becomes workspace-scoped with the optional project filter described in the meetings calendar section below.
- **`lib/meetings/meeting-pages.ts`** - creating a meeting no longer resolves a project first; the agenda page still comes from a wiki space (`spaceKey`). The webhook payload gets `projectKey: string | null`.
- **`lib/meetings/write.ts` / `action-items.ts`** - update/archive/restore work off `meetingById`. Action-item conversion resolves the target project as `meeting.projectId ?? input projectKey`; without either it returns a validation error (`meetings.projectRequired`), and the UI shows a project picker when the meeting is untagged. `validateRefs` for the assignee uses that target project.
- **`lib/meetings/notify.ts`** - `filterViewable` disappears (any attendee is a workspace member who can see the meeting); `ReminderMeeting` keys off `workspaceId` plus an optional `projectKey`; links become `/w/<ws>/meetings/<id>`.
- **`lib/feeds/service.ts`** - meetings join `workspaces` on `meetings.workspace_id` (project left join for the label), skip the project-visibility check, and link to the workspace route.
- **`lib/search/service.ts`** - meetings scope by workspace membership; the project join is optional (for display); result `projectKey` becomes optional.
- **`lib/attachments/list.ts` / `download.ts`** - meeting attachments authorize through `meeting:view` / `meeting:edit` instead of the project role.
- **`lib/notifications/*`, `lib/webhooks/events.ts`, `lib/issues/read-model-detail.ts`, `components/issues/issue-view.tsx`** - links and payloads use the workspace meeting URL; project key is optional.
- **Project overview** (`app/w/[ws]/p/[key]/page.tsx`) - its meetings card filters the workspace list by the project or links to `/w/<ws>/meetings?project=<KEY>`; remove it if it adds noise.
- **Mock API** - add `/workspaces/:slug/meetings` (aggregate fixtures, optional `?project=`) in `lib/mock/api.ts`, keep `lib/mock/meeting-types.ts` in step (`projectKey` nullable), and update the route doc list plus README examples. The old project meetings mock path can redirect or stay as a filtered alias.
- **Seeds** - `db/seed.ts` / `db/seed-demo.ts` insert `workspaceId` on every meeting and keep the project tag.

## Frontend changes

- Move the four route folders under `app/w/[ws]/meetings/` and add the calendar route. Breadcrumbs become `[workspace.name, nav("meetings"), ...]` with no project key.
- `MeetingForm` gains an optional project select (clearable); `MeetingCreateClient`/`MeetingEditClient` take workspace-level hrefs; `MeetingDetailClient` shows the project tag when set and renders a project picker on "Create issue" when untagged.
- `MeetingsClient` drops the required `projectKey`, adds the project filter, and keeps search/kind/archived.
- `MeetingsCalendarClient` (see Meetings calendar below) reads the same workspace list.
- `command-center.tsx` links to `/w/<ws>/meetings/<id>`.
- i18n: `meetings.project`, `meetings.noProject`, `meetings.projectRequired`, `meetings.filterProject`, `meetings.viewList`, `meetings.viewCalendar`, `meetings.calendarHint`, `meetings.calendarEmpty`, workspace-level breadcrumbs; `nav.meetings` stays. `en.json` and `ja.json` together.

## Meetings calendar

The calendar is the second half of this change: once meetings live in the workspace, `/w/<ws>/meetings/calendar` shows them in month, week and agenda views. It shows meetings only - no issues, no issue sheet, no tray, no drag-and-drop.

- **Entry.** A `List | Calendar` segmented switch in the `PageHeader` actions on both pages; switching keeps `q`, `kind`, `archived` and `project`. The calendar adds `month`, `view` and `day`.
- **Toolbar.** Previous/next period, the period heading, Today, then Month/Week/Agenda pills. A second row carries search, kind pills, the archived pill, a project select (only when tagged meetings exist) and New meeting when the viewer can create and has an editable agenda space.
- **Views.** Month uses `MonthCalendar` (`hideToolbar`, `maxChipsPerDay={3}`) and falls back to the agenda on phones; week reuses `WeekCalendar` with drag disabled; agenda reuses `AgendaCalendar`. Chips carry the time in the viewer's time zone (all-day first, no time) and the kind.
- **Empty state.** `EmptyState` with Clear filters when filters are active, otherwise New meeting.
- **URL state.** `month=YYYY-MM`, `view=month|week|agenda`, `day=YYYY-MM-DD` (week anchor), `q`, `kind`, `project`, `archived=1`; invalid values fall back like the project calendar.
- **Page.** `app/w/[ws]/meetings/calendar/page.tsx`: auth preamble, viewer time zone and today, grid bounds from `monthGrid`/`weekGrid`, meetings for the workspace (optionally one project), spaces/members only when the New meeting button needs them.
- **Query.** `listMeetingsInRange(ctx, workspaceId, fromIso, toIso, opts?)` in `lib/meetings/read.ts`, workspace-scoped with optional `projectKey`, `query`, `kind` and `includeArchived`; ordered by date, all-day first, start time, title. `likePattern` moves out of `list.ts` so both queries share it.
- **Model.** `lib/meetings/calendar-model.ts` maps rows to calendar entries (`kind: "meeting"`, `timeLabel` in the viewer zone) and parses the month param.
- **Components.** `components/meetings/meetings-calendar-client.tsx` and `meetings-view-switch.tsx`; move `AgendaCalendar` to `components/ui/agenda-calendar.tsx` and make `WeekCalendar`'s drag props optional.
- **Shared helpers.** Extract the generic date/view helpers from `lib/projects/calendar-model.ts` into `lib/calendar/model.ts` and re-export them, as listed in the backend changes.
- **Tests.** `tests/meetings/calendar-range.test.ts` (bounds, archived, kind, search, project filter, ordering, workspace scoping, permission), `tests/meetings/calendar-model.test.ts`, `tests/components/meetings-calendar-client.test.tsx`, and the meetings e2e spec.

## Files

| Area        | Main files                                                                                                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema      | `db/schema/meetings.ts`, a new `db/migrations/00XX_workspace_meetings.sql`, `db/seed.ts`, `db/seed-demo.ts`                                                                                    |
| Permissions | `lib/permissions/can.ts`, permission tests, `.claude/skills/permissions` if the rule is worth recording                                                                                       |
| Services    | `lib/meetings/{access,list,read,schemas,meeting-pages,write,action-items,notify}.ts`, `lib/feeds/service.ts`, `lib/search/service.ts`, `lib/attachments/{list,download}.ts`                     |
| Actions     | `app/actions/meetings.ts`                                                                                                                                                                   |
| Routes      | `app/w/[ws]/p/[key]/meetings/**` → `app/w/[ws]/meetings/**`, redirects                                                                                                                      |
| Shell       | `components/shell/{nav-items,project-nav-items,shell-nav}.ts`, `components/shell/command-center.tsx`                                                                                         |
| UI          | `components/meetings/*`, `components/issues/issue-view.tsx`, `app/w/[ws]/p/[key]/page.tsx`                                                                                                   |
| Mock        | `lib/mock/{api,types,meeting-types}.ts`, `app/api/mock/[...path]/route.ts`, `README.md`                                                                                                       |
| Calendar    | `app/w/[ws]/meetings/calendar/page.tsx` + `loading.tsx`, `components/meetings/meetings-calendar-*.tsx`, `components/ui/agenda-calendar.tsx`, `lib/meetings/calendar-model.ts`, `lib/calendar/model.ts` |
| Tests       | `tests/meetings/*`, `tests/components/meeting-*.test.tsx`, `tests/components/meetings-client.test.tsx`, search/feed/notification/attachment tests, `e2e/meetings.spec.ts`                     |
| Docs        | `docs/features.md`, this report                                                                                                                                                              |

## Implementation steps

1. **Schema + migration.** Add `workspace_id`, backfill from projects, set `NOT NULL` and the FK, relax `project_id` to nullable with `SET NULL`, add the workspace index, archive all existing meetings. Update seeds and schema tests. Verify migrate/rollback on a scratch database.
2. **Permissions + access.** Add the meeting actions, rewrite `access.ts` and the permission tests (`meeting:view` by any member, no project restriction, archive rule).
3. **Services.** `list/read/schemas/meeting-pages/write/action-items/notify`, then the conversion rule. Update `tests/meetings/meetings.test.ts` as the main guard.
4. **Routes + shell.** Move the route tree, redirects, rail item, remove the project entry, update `shell-nav` tests and the command palette. Forms and detail pages with the optional project select.
5. **Meetings calendar.** Build the workspace calendar described above (route, shared views, filters, tests).
6. **Integrations.** Feed, search, notifications/email, webhooks, attachments, project overview, mock API.
7. **Cleanup and docs.** Remove dead project-scoped helpers and i18n keys, update `docs/features.md`, run the full suite.

## Testing

- **Migration:** fresh migrate plus an upgrade from a database with project meetings; assert `workspace_id` is backfilled, `project_id` survives as a tag, everything is archived, and deleting a project sets the tag to null without deleting the meeting.
- **Permissions:** each new action for member/owner/API token, and the archive rule (creator, owner, tagged-project lead).
- **Services:** update `tests/meetings/meetings.test.ts` (list across projects, project filter, create without a project, conversion with and without a tag, agenda creation, reminders), plus `tests/feeds`, `tests/search`, `tests/notifications`, `tests/attachments` meeting cases.
- **Components:** meeting form project select, detail convert picker, list/calendar project filter.
- **Calendar:** the range, model, component and e2e tests listed in the calendar section.
- **E2E:** `e2e/meetings.spec.ts` against `/w/demo/meetings`: create, edit, archive, action item → issue (tagged and untagged), calendar views.
- **Checks:** `pnpm biome ci .`, `pnpm tsc --noEmit`, `scripts/check-i18n.ts`, full `pnpm test`.

## Risks

- **Breadth.** Nearly every meeting query changes scope; a missed `projectId` condition is a cross-workspace leak. Do it on one branch and run the full suite, with the workspace condition in every meeting query reviewed explicitly.
- **Visibility semantics.** Workspace-level meetings are visible to every workspace member, including ones tagged to a restricted project. That is intended (the tag is metadata), but the UI should not show restricted project details beyond the tag the meeting already carries; the project select only lists projects the viewer can see.
- **Action-item conversion.** Untagged meetings need a project at conversion time; the UI and the server both have to enforce it, and the created issue must link back to the meeting.
- **Agenda pages** stay wiki-space-scoped, so a meeting can be visible while its agenda is restricted; the existing `agendaState` handling already covers that.
- **Old URLs and archived rows.** Redirects keep bookmarks working, but archived meetings are hidden by default - users looking for old meetings need the "Show archived" toggle.
- **Calendar extraction.** `MonthCalendar` and `AgendaCalendar` are already used by the project calendar; moving `AgendaCalendar` must keep its props and output identical (the existing tests are the guard). The meetings calendar's archived toggle is the only place archived meetings appear, so its chips need a muted archived affordance.
