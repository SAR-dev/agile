# 06 — Boards, backlog and sprints

Planning rides on two ideas: **fractional ranks** for manual ordering and **`sprint_ticket_history`** for an accurate record of which tickets were in which sprint, with what estimate, and how they left. Reports are computed from that history plus status events — never reconstructed by guessing from current ticket fields.

![Kanban board with status columns and draggable cards](../screenshots/07-board.png)

## Fractional ordering on the board and backlog

`rank text COLLATE "C"` holds a `fractional-indexing` key (`lib/rank.ts`, [04 — Data model](04-data-model.md)). The board and backlog load a bounded window ordered by `rank` (up to 50 tickets per view; ~500 active tickets per project).

```mermaid
flowchart LR
    Drag["User drops card<br/>between neighbours A and B"] --> Fetch["Read neighbour ranks<br/>from the database"]
    Fetch --> Calc["rankBetween(A.rank, B.rank)<br/>validated by isValidRank()"]
    Calc --> Update["UPDATE tickets SET rank = ...<br/>(AND statusId / sprintId if moved)"]
    Update --> Side["recordSprintJoin / recordSprintLeave<br/>ticket_events · revalidatePath"]
```

Only the dragged row changes; no other ticket is renumbered. On ticket creation, the `UPDATE projects SET next_ticket_number = next_ticket_number + 1` statement takes the project row lock first, which serializes concurrent creates so two transactions cannot pick the same tail rank.

Board grouping can be by status, assignee, priority or epic, with filters above the board; the backlog orders upcoming work and moves tickets into the active sprint. Saved views and filter state live in the URL (see [09 — Search, navigation and UI](09-search-navigation-ui.md)).

## Sprint lifecycle

```mermaid
stateDiagram-v2
    [*] --> planned: createSprint()<br/>sprint:create
    planned --> planned: updateSprint()<br/>(rename / re-date)
    planned --> active: startSprint()<br/>sprint:start<br/>one active sprint per project
    active --> active: updateSprint()<br/>(rename / re-date)
    active --> completed: completeSprint()<br/>sprint:complete<br/>rollover + close history + outcomes
    planned --> [*]: deleteSprint()<br/>only if empty
    completed --> completed: read-only<br/>(reports & history)
```

- **One active sprint per project** is enforced by a partial unique index, with a claim-guarded `UPDATE ... WHERE state = 'planned'` plus explicit handling of the `23505` conflict so racing starts name the winning sprint.
- A completed sprint cannot be edited; a started sprint cannot be deleted. `deleteSprint()` re-checks state and emptiness inside the `DELETE` statement itself so a ticket landing concurrently cannot be silently orphaned.
- `sprint.cycles` in the worker handles automatic sprint cycles (see [10 — Notifications and background jobs](10-notifications-and-jobs.md)).

## `sprint_ticket_history`: the source of truth for reports

Every sprint entry opens a history row (`added_at`, `estimate_at_add`); every exit closes it (`removed_at`, `estimate_at_end`, `outcome`). `lockSprintHistory()` takes sorted per-ticket advisory locks (`pg_advisory_xact_lock(hashtext('sprint-history:' || id))`) so concurrent moves cannot leave two open rows and bulk writers cannot deadlock.

```mermaid
flowchart LR
    subgraph Events["Write side"]
        J["Ticket enters sprint<br/>recordSprintJoin()"] --> H[("sprint_ticket_history<br/>one open row per ticket<br/>(partial unique index)")]
        M["Ticket leaves sprint / archived<br/>recordSprintLeave()"] --> H
        C["completeSprint()<br/>claim + lock + set-based close"] --> H
        S["Status category changes<br/>(todo / in_progress / done)"] --> E[("ticket_events")]
    end
    H --> R1["Burndown & scope change charts"]
    H --> R2["Commitment & velocity"]
    H --> R3["Rollover & outcome breakdown<br/>completed · incomplete_to_backlog<br/>incomplete_to_sprint"]
    E --> R1
    E --> R4["Cumulative flow & team reports"]
```

### What `completeSprint()` does in one transaction

```mermaid
sequenceDiagram
    autonumber
    actor O as Caller (sprint:complete)
    participant L as lib/sprints/lifecycle.ts
    participant DB as PostgreSQL transaction
    participant A as lib/automations/triggers.ts

    O->>L: completeSprint(destination = backlog | next_sprint | new_sprint)
    L->>DB: UPDATE sprints SET state='completed', completed_at=now()<br/>WHERE id=... AND state='active' RETURNING id
    Note over DB: Claim: only one concurrent caller proceeds
    opt destination = next_sprint / new_sprint
        L->>DB: validate target (or create follow-up sprint) inside tx
    end
    L->>DB: lockSprintHistory(tx, candidateIds)<br/>then SELECT tickets ... ORDER BY id FOR UPDATE
    L->>DB: snapshot members (status category, estimate)
    L->>DB: move unfinished tickets to targetSprintId or NULL (backlog)
    L->>DB: set-based close of open history rows with outcome<br/>+ batched insert for members with no open row
    opt rolled over with target sprint
        L->>DB: recordSprintJoin() for unfinished tickets<br/>(after old rows close so outcomes are preserved)
    end
    DB-->>L: commit (destination sprint + member snapshot + history cannot orphan)
    L->>A: fireSprintCompleted()
    A-->>O: CompleteSprintResult
```

The per-ticket advisory locks are taken in the **same order** as ticket moves, and joining tickets locks the sprint row claimed above — so no ticket can change sprint or status between the snapshot and the history writes.

## Delivery views and reports

| View | Data source |
| --- | --- |
| **Board** | Bounded rank-ordered tickets grouped by status/assignee/priority/epic |
| **Backlog** | Unassigned and upcoming sprint work, rank-ordered |
| **Sprints & sprint detail** | `sprints`, `sprint_ticket_history`, status events → burndown, scope changes, commitment, velocity |
| **Epics view** | Ticket hierarchy via `parent_id` and `ticket_types.parent_rule` |
| **Roadmap** | Timeline over start/due dates, sprints and releases |
| **Releases & project calendar** | `project_releases`, `project_components`, `tickets.due_date` |
| **Flow / team / plan reports** | Status transitions and `worklogs` |
| **Baselines** | `baselines` snapshots compared against current scope |
| **Triage** | `tickets.in_triage`, triage assignee rotation |

## Meetings and action items

`meetings`, `meeting_attendees`, `meeting_action_items` and `meeting_reminders` live at the workspace level (the optional project tag is a filter, never an access boundary). A meeting can link an **agenda wiki page**; action items can be **converted into tickets** via `createWithin()` so the new ticket commits together with the record of what it came from. `meeting.reminders` in the worker sends upcoming reminders (see [10](10-notifications-and-jobs.md)).

![Meetings list with date, kind and linked project](../screenshots/09-meetings.png)

## Next

[07 — Wiki and the shared editor](07-wiki-and-editor.md) covers documents, drafts and conflict-aware publishing.
