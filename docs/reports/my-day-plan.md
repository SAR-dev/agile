# My day: daily work plan, sessions and reports

Status: planned, not built. Decisions recorded 2026-12-22 after the review questions below.

## Summary

A per-person daily work plan. At the start of the day someone opens **My day**, pulls in
the issues, wiki pages and comments they mean to work on, and their invited meetings appear
by themselves. Items are started and ended (a timer runs; several may run at once) from the
plan or straight from the issue/page. At day's end a **daily report** is ready on the page, a
**team view** shows who is doing what, and the same data answers a report over **any time
range**. Work planning only: no office attendance.

## Decided

| Topic | Decision |
|---|---|
| Entry point | New **My day** page in the rail |
| Start/End | Timer tracked for the plan and reports only: **no worklog entries** |
| History | One session per start/end pair; overlaps allowed |
| Meetings | Auto-added from the invite; auto-done after their end time |
| Groups | System admin creates groups, assigns users, edits the visibility matrix |
| Membership | **Exactly one group per person** |
| No group | Sees **nobody else** (only their own work) |
| Matrix scope | Owners and project leads **bypass** it |
| Team view | **Running items first, then today's plan**; title + link |
| Group directory | Visible to **everyone**: group, members, and what each person is doing right now |
| Naming | It is a **group**, not a team: the project sidebar's "Team" group is unrelated |
| Team progress graph | **Hours per person**, grouped by group, **stacked bars by source** (issue/page/meeting), on the team view page, **today + range picker**, **respecting the group matrix** |
| Privacy | **Per-item hide** from others |
| Daily report | On **My day**, on demand, CSV export |
| Range report | Any time range |
| Future days | **Yes**: plan tomorrow's day today |

## Data model (draft)

```
work_groups            id, workspace_id, name, created_at
work_group_members     group_id, user_id            -- one row per person (unique user_id)
work_group_visibility  viewer_group_id, visible_group_id
work_plan_items        id, workspace_id, user_id, day, kind (issue|page|comment|meeting),
                       issue_id | page_id | comment_id | meeting_id,
                       status (planned|doing|done|dropped), rank, note,
                       hidden_from_others (bool), created_at
work_sessions          id, workspace_id, user_id, plan_item_id,
                       started_at, ended_at (null = running)
```

- Meetings are **derived** from `meetings` attendees and their times; no copied rows.
- Sessions are server-side, so a closed browser does not stop the timer.
- Reports are computed from items + sessions + meetings.

## Permissions

- **Own work**: always.
- **Others' work**: your group's members per the matrix; with no group you see nobody else.
- **Owners/leads**: bypass the matrix.
- Per-item `hidden_from_others` removes an item from every other person's view.
- Groups admin: system admin; owners manage workspace-level assignment.

## Surfaces

1. **My day** (`/w/<ws>/my-day`): a day selector (today by default, any day), ordered plan,
   inline meetings, Start/End buttons, elapsed time per running item and a day total
   (wall-clock span and sum of items, so overlap is visible not hidden), add-item search over
   issues/pages/comments, carryover prompt for yesterday's unfinished items, hide toggle per
   item, daily report section with CSV.
2. **Add to my day** on issue / wiki page / comment, next to the existing "Add to to-do".
3. **Start working / End** on the issue header and wiki page header, closing the same session.
4. **Team view** (`/w/<ws>/team-now`) grouped by group: running items with live timers first,
   then each visible person's remaining plan for today. Above the list, the **team progress
   graph**: hours per person as stacked bars (issue / page / meeting), people clustered by
   group, today by default with the reports' range picker, limited to what the matrix lets you
   see.
5. **Group directory** (`/w/<ws>/groups`): read-only for everyone; each group lists its
   members and what they are working on right now. Admins edit groups and the matrix from
   their own screen.
6. **Reports**: daily plus any range, per person and per item, meetings vs planned work, CSV.
7. **Groups admin** (`/admin/...` or workspace settings): groups, membership, visibility matrix.
8. **Notifications**: morning nudge to plan the day, end-of-day reminder to close timers (via the
   existing worker/sweep jobs).

## Edge cases

- Day boundary in the user's timezone; sessions spanning midnight split at it.
- Overlapping sessions: exact per-item time; totals show both sum and span.
- Sources deleted/archived/unreadable: the item shows unavailable; the time stays.
- Timer left running overnight: flagged the next morning.
- Meeting moved/cancelled: the plan follows it.
- A person moved to another group mid-day: views change immediately.

## Phases

1. **Schema + services**: migrations, group/matrix resolution, item CRUD, start/end, meeting
   sync, aggregates; unit and integration tests with the permission matrix.
2. **My day**: page, add search, start/stop, meetings, day selector, carryover, totals, hide
   toggle; en/ja; mobile.
3. **Groups + team view**: groups admin, matrix, the everyone-visible group directory, the
   team-now page with the stacked-bar progress graph (hours per person, grouped, range picker).
4. **Reports + notifications**: daily and range reports with CSV, morning/evening nudges,
   mock-API fixture if a demo needs one.

## Testing

- **Unit**: session math (overlap, midnight split, timezone), meeting auto-done, matrix
  resolution (member / no group / owner bypass), hidden items.
- **Integration**: service layer against Postgres; a member of group A sees group B only when
  the matrix says so.
- **e2e**: plan an issue then start/end and the daily report carries the time; a second group
  cannot see it; the team view shows a running timer with title and link; a range report
  matches the daily numbers; hiding one item removes it from others' views.
- **i18n**: every new string in `en` and `ja` (the parity test enforces it).

## Risks / later

- Timezone handling around midnight sessions.
- The progress graph must read the same permission resolution as the team view, or the two
  will disagree about who is visible.
- Live timers in the team view (poll vs SSE; the app's 60 s poll pattern is probably enough).
- Whether hidden items stay hidden from owners/leads is a policy call to revisit.
