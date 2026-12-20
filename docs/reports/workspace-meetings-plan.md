# Workspace-level meetings: plan

**Status:** proposed, not implemented. The project timeline (`project-calendar-timeline-plan.md`) is already implemented, so project meetings are temporarily off the project calendar until the meetings calendar in Phase 4 below lands.

**Goal.** Move meetings from projects to the workspace. A meeting belongs to a workspace and may carry an optional project tag. Meetings get a rail item and a calendar; the project sidebar loses its Meetings entry.

## Decisions

1. **Optional project tag.** `meetings.project_id` becomes nullable. The tag is a filter and the default target for action-item → issue conversion. It is never an access boundary.
2. **Start fresh.** Existing meetings are archived, not deleted. Their rows and agenda pages stay for audit and show under "Show archived".
3. **Simple permissions.** Two new actions, both allowed for members: `meeting:view` (also a read-scope token action) and `meeting:edit` (create, update, action items). Archive/restore: the creator or the workspace owner. No project is ever passed to these checks.
4. **Calendar is month + agenda.** No week view and no drag-and-drop. Agenda is the phone default. This keeps `WeekCalendar` out of the meetings work entirely.
5. **Old URLs redirect** to the workspace equivalents, so bookmarks keep working.

## Routes

| Old                                  | New                          |
| ------------------------------------ | ---------------------------- |
| `/w/<ws>/p/<key>/meetings`           | `/w/<ws>/meetings`           |
| `/w/<ws>/p/<key>/meetings/new`       | `/w/<ws>/meetings/new`       |
| `/w/<ws>/p/<key>/meetings/<id>`      | `/w/<ws>/meetings/<id>`      |
| `/w/<ws>/p/<key>/meetings/<id>/edit` | `/w/<ws>/meetings/<id>/edit` |
| (new)                                | `/w/<ws>/meetings/calendar`  |

The list gets an optional `?project=<KEY>` filter.

## Phases

Each phase leaves `pnpm tsc --noEmit`, `pnpm biome ci .`, `scripts/check-i18n.ts` and `pnpm test` green and can merge on its own.

### Phase 1: Schema and permissions (no behaviour change)

- `db/schema/meetings.ts`: add `workspaceId` (not null, FK to workspaces, cascade); make `projectId` nullable with `ON DELETE SET NULL`; add `meetings_workspace_date_idx` on `(workspaceId, meetingDate)`; keep `meetings_project_date_idx`.
- Migration `db/migrations/00XX_workspace_meetings.sql`: add `workspace_id`, backfill from each meeting's project, then set not null, relax `project_id`, recreate the FK. Do **not** archive anything yet.
- `lib/permissions/can.ts`: add `meeting:view` and `meeting:edit`; add `meeting:view` to `READ_ACTIONS`. Update permission tests.
- Existing project-scoped services set `workspaceId` on create. Seeds (`db/seed.ts`, `db/seed-demo.ts`) set `workspaceId`.

**Done when:** the app behaves exactly as before; the migration works fresh and as an upgrade, and the backfill is asserted in a test.

### Phase 2: Cutover to the workspace

Backend:

- `lib/meetings/access.ts`: `meetingById` selects by `id + workspace_id` and left-joins the project for key/name. Checks use the new actions with no `projectId`.
- `list.ts`, `read.ts`, `schemas.ts`, `write.ts`, `meeting-pages.ts`: scope by `meetings.workspaceId`; `projectKey` is optional on create and list. `likePattern` moves to a shared spot. View types carry `projectKey: string | null` and `projectName: string | null`.
- `action-items.ts`: the target project is `meeting.projectId ?? input projectKey`; with neither, return `meetings.projectRequired`.
- `notify.ts`: drop `filterViewable` (every attendee is a workspace member); links use the workspace URL.
- Add a second migration that archives every existing meeting.

Frontend:

- Move the four route folders to `app/w/[ws]/meetings/**`; add redirects from the old paths. Breadcrumbs become `[workspace.name, nav("meetings"), ...]`.
- `MeetingForm`: optional, clearable project select (only projects the viewer can see). `MeetingDetailClient`: shows the tag; "Create issue" shows a project picker when untagged. `MeetingsClient`: project filter.
- Shell: add a Meetings rail item between Projects and Wiki; remove `"meetings"` from `PROJECT_SECTIONS` and `project-nav-items.ts`; `sectionFromPath` maps `/w/<ws>/meetings...` to `"meetings"`; `sidebarFor` returns `null`.
- i18n (`en.json` and `ja.json` together): `meetings.project`, `noProject`, `projectRequired`, `filterProject`.

**Done when:** list, create, edit, archive and action-item → issue work at `/w/demo/meetings` (tagged and untagged), old URLs redirect, and the project sidebar has no Meetings item.

### Phase 3: Integrations

Make every other consumer workspace-scoped, with the project join optional (display only):

- `lib/feeds/service.ts`, `lib/search/service.ts` (result `projectKey` optional), `lib/attachments/{list,download}.ts` (authorize via `meeting:view` / `meeting:edit`).
- Notifications and email, `lib/webhooks/events.ts` (`projectKey: string | null`), `lib/issues/read-model-detail.ts`, `components/issues/issue-view.tsx`, `components/shell/command-center.tsx`: link to `/w/<ws>/meetings/<id>`.
- Project overview meetings card: link to `/w/<ws>/meetings?project=<KEY>`, or remove it.
- Mock API: add `/workspaces/:slug/meetings` (optional `?project=`), make `projectKey` nullable in `lib/mock/meeting-types.ts`, update the route list and `README.md`.

**Done when:** a meeting with no project shows up in search, the calendar feed, notifications and the command palette, and meeting attachments follow the new permissions.

### Phase 4: Meetings calendar

- `lib/calendar/model.ts`: extract the generic date/grid helpers from `lib/projects/calendar-model.ts` and re-export them from the old file so existing imports do not change.
- Move `AgendaCalendar` to `components/ui/agenda-calendar.tsx` with identical props and output.
- `lib/meetings/read.ts`: `listMeetingsInRange(ctx, workspaceId, fromIso, toIso, opts?)` with optional `projectKey`, `query`, `kind`, `includeArchived`; ordered by date, all-day first, start time, title.
- `lib/meetings/calendar-model.ts`: rows → calendar entries (`timeLabel` in the viewer's time zone) and `month` param parsing.
- `app/w/[ws]/meetings/calendar/page.tsx` + `loading.tsx`, `components/meetings/meetings-calendar-client.tsx`, `meetings-view-switch.tsx` (`List | Calendar` in the `PageHeader`, keeping `q`, `kind`, `archived`, `project`).
- Toolbar: previous/next, period heading, Today, Month/Agenda pills; then search, kind pills, archived pill, project select, New meeting. Month falls back to agenda on phones. Archived chips look muted.
- URL state: `month=YYYY-MM`, `view=month|agenda`, `q`, `kind`, `project`, `archived=1`; invalid values fall back to defaults.
- i18n: `meetings.viewList`, `viewCalendar`, `calendarHint`, `calendarEmpty`.

**Done when:** the calendar shows workspace meetings in month and agenda views with working filters, and the project calendar still renders with `AgendaCalendar` from its new location.

### Phase 5: Cleanup and docs

Remove dead project-scoped helpers and unused i18n keys, update `docs/features.md`, run the full suite.

## Testing

- **Migration:** fresh and upgrade; `workspace_id` backfilled; `project_id` kept as the tag; deleting a project nulls the tag and keeps the meeting; Phase 2's migration archives everything.
- **Permissions:** `meeting:view` / `meeting:edit` for member, owner and API token; archive for creator and owner only.
- **Services:** update `tests/meetings/meetings.test.ts` (list across projects, project filter, create without a project, conversion with and without a tag, agenda creation, reminders) plus the feed, search, notification and attachment meeting cases. Every meeting query gets a test that another workspace's meetings never appear.
- **Calendar:** `tests/meetings/calendar-range.test.ts`, `tests/meetings/calendar-model.test.ts`, `tests/components/meetings-calendar-client.test.tsx`.
- **E2E:** `e2e/meetings.spec.ts` against `/w/demo/meetings`: create, edit, archive, action item → issue, calendar.

## Risks

- **Cross-workspace leak.** Nearly every meeting query changes scope, and a missed workspace condition leaks data. Review the workspace condition in every meeting query explicitly and keep the isolation tests above.
- **Visibility.** Every workspace member sees every meeting, including ones tagged to a restricted project. That is intended; the UI shows only the tag the meeting already carries.
- **Untagged conversion.** The server and the UI must both require a project when converting an action item on an untagged meeting.
- **Agenda pages** stay wiki-space-scoped, so a meeting can be visible while its agenda is restricted; `agendaState` already handles this.
- **Archived history.** Old meetings are hidden by default; users need "Show archived" to find them.
