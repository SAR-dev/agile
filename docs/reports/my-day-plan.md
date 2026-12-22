# My day: daily work plan, sessions and reports

Status: phase 1 built (schema, services, tests on `feat/my-day`); phases 2-5 planned.
Decisions recorded 2026-12-22, revised 2026-12-23 (visibility matrix removed, review
findings added), open questions answered 2026-12-23.

## Summary

A per-person daily work plan. At the start of the day someone opens **My day**, pulls in
the issues, wiki pages and comments they mean to work on, and their invited meetings appear
by themselves. Items are started and ended (a timer runs; several may run at once) from the
plan or straight from the issue/page. At day's end a **daily report** is ready on the page, a
**team view** shows everyone in the workspace what people who use My day are doing, and the same data answers a report over **any time
range**. Work planning only: no office attendance.

## Decided

| Topic | Decision |
|---|---|
| Entry point | New **My day** page in the rail |
| Start/End | Timer tracked for the plan and reports only: **no worklog entries** |
| History | One session per start/end pair; overlaps allowed |
| Meetings | Auto-added from the invite; auto-done after their end time |
| Visibility | **No matrix.** Every workspace member can see the activity of anyone who uses My day |
| Groups | **None** |
| Titles | **System admin assigns** each user's title (the existing `job_title`); users see it but cannot edit it |
| Team view | **Running items first, then today's plan**; title + link |
| Team timeline graph | **One row per user**, their work on a **24-hour line**, one day at a time |
| Privacy | **Per-item hide** from others, including owners; hidden items are left out of others' lists and graphs |
| Daily report | On **My day**, on demand, CSV export: per item time, meetings attended, the day total, and what rolled over |
| Range report | Any time range, on **My day**, runnable by anyone for anyone who uses My day |
| Meeting titles | **Not masked** in shared views, like item titles |
| Default visibility | Items are **visible** unless hidden on request (at add/start or later) |
| Forgotten timer | The stored time is **capped at 12 h** and flagged for editing; the timer keeps running |
| Mock fixtures | **None**: My day is personal data, like todos |
| Future days | **Yes**: plan tomorrow's day today |

## Data model (draft)

```
work_plan_items     id, workspace_id, user_id, day,
                    source_type (issue|page|comment|page_comment|meeting), source_id,
                    status (planned|done|dropped), rank, note,
                    hidden_from_others (bool), created_at
                    -- unique (user_id, workspace_id, day, source_type, source_id)
work_sessions       id, workspace_id, user_id, plan_item_id,
                    started_at, ended_at (null = running)
                    -- one running session per item
```

- `source_id` has **no foreign key** (as in `todos`), so deleting a source keeps its time.
- A running session is what "doing" means; there is no separate status.
- Meetings are **derived** from attendees and times. A row is created only when someone hides,
  reorders or annotates one. All-day meetings and ones with no duration count as zero hours.
- Past reports follow later meeting edits (accepted).
- Sessions are server-side, so a closed browser does not stop the timer.
- Reports are computed from items + sessions + meetings.

## Permissions

- **Own work**: always.
- **Others' work**: any member of the workspace, for anyone who uses My day. Never outside it.
- **Item titles are not masked.** Every member sees the title of every item that is not hidden,
  including items from restricted projects and wiki spaces. Opening the link still needs
  access to the source.
- Per-item `hidden_from_others` removes an item from every other person's view.
- Anyone who does not want an item seen **hides it or does not log it**. Users are told this
  clearly (see below).

## Telling users

- **First use** (before the first item or timer, from any entry point), with a confirm button:
  "Everyone in this workspace can see what you add to My day, including titles from restricted
  projects and pages. Your invited meetings appear automatically. To keep something private, hide it or don't log it."
- **Always on My day**: "Visible to everyone in this workspace unless hidden."
- **At the moment of adding or starting**: a "Hide from others" option, so a private item is
  never visible, even briefly.
- Each item shows whether it is visible or hidden.
- All of this text ships in `en` and `ja`.

## Surfaces

1. **My day** (`/w/<ws>/my-day`): a day selector (today by default, any day), ordered plan,
   inline meetings, Start/End buttons, elapsed time per running item and a day total
   (wall-clock span and sum of items, so overlap is visible not hidden), add-item search over
   issues/pages/comments, carryover prompt for yesterday's unfinished items, hide toggle per
   item, session edit/delete, daily report section with CSV.
2. **Add to my day** on issue / wiki page / comment, next to the existing "Add to to-do".
3. **Start working / End** on the issue header and wiki page header, using the same session.
   Start creates today's plan item if there is none.
4. **Team view** (`/w/<ws>/team-now`): one list of people, each with name and title; running
   items with live timers first, then the rest of today's plan. Above it, the **team timeline
   graph** (below).
5. **Titles** (`/admin/users`): the system admin sets or clears a user's title, recorded in the
   admin audit log. The title field on the account profile becomes read-only. One title per
   user across all workspaces; existing titles are kept.
6. **Reports**: daily plus any range, per person and per item, meetings vs planned work, CSV.

## Team timeline graph

A timeline of one day: **who worked on what, and when**. One row per user, the user in the
first column, their work on a 00:00 to 24:00 line.

```
                     ◀  Wed, Dec 23  ▶   [Today]
User                00    03    06    09    12    15    18    21    24
Aiko Sato                              [ENG-12 ][Sync]  [Docs: Auth ]
Developer  6h 10m                         [ENG-15 ]
Ben Carter                               [Sync]  [ENG-20   ▶
Designer   3h 45m
Chen Wei
QA engineer  0h
```

- **Rows:** everyone who uses My day, sorted by name, with title and the day's total.
- **Blocks:** one per timer session or meeting, placed at its start and end time, labelled with
  the issue key, page title or meeting title. Colour shows the kind (issue, page, meeting);
  issue comments count as issues and page comments as pages.
- **Overlaps:** blocks that share time go on separate lines (lanes) inside the user's row.
  Take blocks by start time and put each in the first lane that is free, so lanes are reused
  and the row is only as tall as the busiest moment. A row shows up to **3 lanes**; further
  blocks sit behind a "+N more" control that expands the row. Running timers and then longer
  blocks take priority for the visible lanes. Blocks are never drawn on top of each other.
- **Details:** hover or tap a block for title, start, end, duration and link. Short blocks
  have a minimum width and no label.
- **Running timers** reach the "now" line and are marked ▶. Upcoming meetings are outlined.
- **Day:** previous / next / date picker, today by default.
- **Timezone:** the whole axis is in the **viewer's** timezone, so rows line up. Sessions
  crossing midnight are cut at the edge.
- **Total:** clock time covered, so overlapping work is not counted twice. Future meeting time
  and all-day meetings are not counted.
- **Hidden items** are not drawn or counted, for every viewer including their owner.
- **Phone:** the user column stays fixed, the timeline scrolls sideways and opens at "now".
- **States:** skeleton while loading, retry on failure, an explanation when nobody uses My day
  yet. Refreshes every 60 s while visible.
- **Build:** positioned HTML blocks (not a Recharts bar chart), theme colour tokens with a
  legend, and each block reachable by keyboard with a text label.

## Edge cases

- Day boundary in the user's timezone; sessions spanning midnight split at it.
- Overlapping sessions: exact per-item time; totals show both sum and span.
- Sources deleted/archived/unreadable: the item shows unavailable; the time stays.
- Forgotten timer: capped at 12 hours, flagged, and editable.
- Overlap: the timeline draws it on separate lines; item detail keeps raw time.
- Meeting moved/cancelled: the plan follows it.
- Nobody has used My day yet: the team view explains how to appear there.

## Phases

1. **Personal schema + services**: migrations, item CRUD, start/end/edit, meetings, aggregates.
2. **My day**: page, add search, timers, session editing, meetings, day selector, carryover,
   totals, hide toggle, daily report with CSV.
3. **Team view**: visibility notice, team-now page, timeline graph.
4. **Titles**: admin assignment, read-only profile field.
5. **Range reports**.

Every phase ships with tests, en/ja, mobile and the mock-API decision (`AGENTS.md`).

## Testing

- **Unit**: session math (covered time, midnight split, timezone, 12-hour cap), meeting
  auto-done, hidden items.
- **Integration**: service layer against Postgres; non-members see nothing; an item added as
  hidden never appears to others; one running session per item.
- **e2e**: plan, start/end and the report carries the time; another member sees the running
  timer; hiding an item removes it from others' views; a range report matches daily numbers.
- **i18n**: every new string in `en` and `ja` (the parity test enforces it).

## Risks / later

- Timezone handling around midnight sessions.
- Live timers in the team view (poll vs SSE; the app's 60 s poll pattern is probably enough).
- Optional "Log this time" button to create a worklog from a session (never automatic).
- Profiles already have a free-text `team` field; keep it for now.
