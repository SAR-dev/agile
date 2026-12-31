# 05 — Tickets and collaboration

A ticket is one piece of work, numbered like `ENG-42`. Its page is the single place for fields, rich-text description, comments, links, watchers, attachments, checklists, worklogs and the activity trail. The full ticket page and the side sheet share one loader (`lib/tickets/view-data.ts`) and one component so the two surfaces cannot drift.

![Ticket detail: fields, description, activity and comments](../screenshots/06-ticket-detail.png)
![Ticket list with filters, status badges and create button](../screenshots/05-ticket-list.png)

## Creating a ticket: number allocation and transaction ordering

Ticket numbers are allocated **inside the create transaction**, not with a sequence or a separate counter service.

```mermaid
sequenceDiagram
    autonumber
    actor U as User (or /api/v1 caller)
    participant A as app/actions/tickets.ts
    participant C as lib/tickets/create.ts
    participant DB as PostgreSQL (transaction)
    participant FX as Side effects

    U->>A: createTicketAction(projectKey, title, ...)
    A->>A: Zod parse → requireCtx() → assertCan("ticket:create")
    A->>C: create(ctx, workspaceId, input)
    C->>DB: resolve project, statuses, types
    opt template chosen
        C->>DB: loadTemplateForCreate() merges type,<br/>description, checklist and custom values<br/>under caller's explicit inputs
    end
    opt API token + project.triageEnabled
        C->>DB: increment triageRotationIndex<br/>pick next active triage assignee → inTriage = true
    end
    C->>DB: validateParent / validateLabels /<br/>validateRefs / validateCustomValues
    C->>DB: UPDATE projects SET next_ticket_number = next_ticket_number + 1<br/>RETURNING next_ticket_number - 1
    Note over DB: This UPDATE takes the project row lock,<br/>serializing concurrent creates — so both the<br/>number AND the tail rank are unique and gap-free
    C->>DB: SELECT last rank FROM tickets WHERE project_id = ...<br/>rank = rankBetween(last.rank, null)
    C->>DB: INSERT tickets (descriptionJson + descriptionText,<br/>status, assignee, reporter, sprintId, estimate...)
    C->>DB: writeCustomValues, sprint history join,<br/>ticket_labels, ticket_watchers<br/>(manual > assignee > reporter, first reason wins),<br/>ticket_checklist_items, "created" ticket_event
    DB-->>C: commit
    C->>FX: template subtasks, read-back,<br/>notifyTicketMentions(), fireTicketCreated()
    FX-->>U: TicketDetail / ActionResult
```

A subtask inherits its parent's sprint unless told otherwise, but never inherits a **completed** sprint. `createWithin()` lets another feature (for example converting a meeting action item) stage a ticket inside its own transaction; `finishCreate()` runs the post-commit side effects.

## Fields, types, hierarchy and workflow

| Area | Implementation |
| --- | --- |
| Types & statuses | Workspace-managed `ticket_types` (`task`, `bug`, `story`, `epic`, `subtask`) and `statuses` with `category` (`todo`, `in_progress`, `done`); `descriptionJson` + `descriptionText` twin in one transaction |
| Fields | Assignee, reporter, priority, labels, estimate, start/due dates, component, release, parent/sprint, `project_fields` custom values (text, number, select, user, date, checkbox) with `validateCustomValues(..., { requireAll: true })` |
| Hierarchy | `parentRule` distinguishes `epic`, `epic_child`, `subtask`; `lib/tickets/validate.ts` + DB triggers `tickets_validate_parent`, `ticket_types_validate_children`, `tickets_validate_workspace` |
| Workflow rules | Transition checks, required fields and blocker enforcement on move (`lib/tickets/move.ts`, `lib/tickets/blockers.ts`) |
| Blockers | `ticket_links` rows with canonical `type = 'blocks'`; `listOpenBlockers()` finds non-deleted, non-Done sources. Only a project lead (workspace owner or listed lead) may call `ticket:overrideBlocked` to confirm Done past open blockers; `visibleBlockers()` narrows the displayed key/title list to projects the caller can view, while **enforcement** counts every open blocker |
| Templates | `ticket_templates` seed type, description, checklist and custom fields, then create their subtasks after the parent commits |
| Saved filters & CSV | `saved_filters` plus list filtering (`lib/tickets/filter-model.ts`, `page-filters.ts`) and CSV export |
| Baselines | `baselines` snapshots for comparing scope/state over time |

### Archiving never strands children

`archiveInTx()` (`lib/tickets/archive.ts`) is a soft delete (`deleted_at`) under `lockProjectHierarchy`:

```mermaid
flowchart LR
    Start["Archive ticket"] --> Lock["lockProjectHierarchy(tx, projectId)<br/>(blocks concurrent subtask inserts)"]
    Lock --> Sub{"Live subtasks<br/>(parentRule = subtask)?"}
    Sub -- Yes --> Refuse["ValidationError:<br/>detach subtasks first"]
    Sub -- No --> Leave["recordSprintLeave(tx, ticketId)<br/>closes sprint history stint"]
    Leave --> Detach["For each other live child:<br/>parentId = null + parentId activity event"]
    Detach --> Soft["tickets.deleted_at = now()<br/>+ deleted activity event"]
```

Deleted tickets keep their `rank` so restoring a parent does not silently reattach detached children or reshuffle the backlog.

## Ticket links and development links

`RELATION_STORAGE` (`lib/tickets/links.ts`) normalizes user-facing relations into canonical rows:

| User selects | Stored row | Inverse view |
| --- | --- | --- |
| `blocks` | `(self → other, blocks)` | `is blocked by` |
| `is blocked by` | `(other → self, blocks)` | `blocks` |
| `relates to` | `(self → other, relates)` | `relates to` (canonical ordering CHECK prevents duplicate pairs) |
| `duplicates` / `is duplicated by` | canonical `duplicates` row | inverse label |

A recursive CTE `blocksPathExists` walks `blocks` edges with `UNION` (cycle-safe) to reject a link that would introduce a dependency cycle. `ticket_dev_links` records linked branches, commits and pull requests; `removed_at` makes a removal permanent for later inbound events (see [12 — Integrations, webhooks and automations](12-integrations-and-automations.md)).

## Triage and activity trail

- **Triage queue:** API-token creations on a project with `triageEnabled` land in the queue (`inTriage = true`) and rotate through `project.triageAssigneeIds`, skipping inactive assignees. Accept and snooze require `ticket:edit`; declining or merging archives the ticket and therefore requires `ticket:delete` (`lib/tickets/triage.ts`).
- **Activity:** `ticket_events` records field changes, status transitions, links, attachments and archive events. Ticket close/reopen/pin/unpin comment events are excluded from home and project activity feeds to avoid noise.
- **Shared view:** `lib/tickets/view-data.ts` drives both the full page and the side sheet, including activity, relations and comment threads.

## Comment threads, reactions, checklists and worklogs

```mermaid
erDiagram
    TICKETS ||--o{ COMMENTS : "root threads"
    COMMENTS ||--o{ COMMENTS : "one level of replies"
    COMMENTS ||--o{ COMMENT_REACTIONS : "emoji reactions"
    PAGES ||--o{ COMMENTS : "page threads"
    TICKETS ||--o{ CHECKLIST_ITEMS : "ranked items"
    TICKETS ||--o{ WORKLOGS : "time spent"
    COMMENTS ||--o{ ATTACHMENTS : "optional files"
```

**Threads** (`lib/comments/*`, shared by tickets and wiki pages):

- Root comments have `resolved_at` (closed) and can be reopened by a reply. The default list returns the **pinned summary**, open threads plus `closedCount`; closed threads are a separate paged read fetched when the disclosure opens.
- One root comment per object can be pinned as a summary (`pinned_at`, `pinned_by`). Pinning locks the parent row (`FOR UPDATE`) so concurrent pins cannot collide; closing or deleting a pinned comment unpins it.
- Reply depth is capped at one level by `comments_validate_reply` / `page_comments_validate_reply`.
- `@` mentions are parsed from `bodyText` (`lib/mentions`, `lib/comments/mentions.ts`) and checked against the reader's access before notification. Editing a comment notifies only **newly added mentions**.
- Reactions live in `comment_reactions`; toggling a reaction creates no notification.

**Checklists and worklogs:** `ticket_checklist_items` use fractional `rank`; `worklogs` record effort and are soft-deleted (`deleted_at`) so history remains intact.

## Notification and automation side effects

After the main write commits, ticket events fan out to:

- `lib/notifications/bus.ts` → in-app notification rows (assignee, watchers, mention targets, parent comment author), filtered to exclude the actor and inaccessible resources;
- `lib/automations/triggers.ts` → matching automation rules (see [12](12-integrations-and-automations.md));
- `lib/jobs/*` → email or digest jobs when preferences require them (see [10](10-notifications-and-jobs.md));
- `revalidatePath()` → refresh cached pages.

## Next

[06 — Boards, backlog and sprints](06-boards-backlog-sprints.md) explains how these tickets are ordered, planned and reported on.
