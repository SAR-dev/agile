# 04 — Data model and database rules

PostgreSQL 16 is the single source of truth for **application data, sessions, full-text search and the job queue (pg-boss)**. Drizzle (`db/schema/*.ts`) defines 91 tables across 21 schema files; 58 SQL migrations in `db/migrations/` add extensions, generated columns, constraints, partial unique indexes and triggers. There is no Redis and no separate search service.

## Core entity relationships

```mermaid
erDiagram
    USERS ||--o{ MEMBERSHIPS : "belongs to"
    USERS ||--o{ SESSIONS : "has"
    USERS ||--o{ API_TOKENS : "creates"
    WORKSPACES ||--o{ MEMBERSHIPS : "has"
    WORKSPACES ||--o{ PROJECTS : "contains"
    WORKSPACES ||--o{ SPACES : "contains"
    PROJECTS ||--o{ PROJECT_MEMBERS : "restricts via"
    PROJECTS ||--o{ STATUSES : "defines"
    PROJECTS ||--o{ TICKET_TYPES : "defines"
    PROJECTS ||--o{ TICKETS : "numbers"
    PROJECTS ||--o{ SPRINTS : "runs"
    TICKETS ||--o{ TICKETS : "parent / epic / subtask"
    TICKETS ||--o{ COMMENTS : "has threads"
    TICKETS ||--o{ TICKET_LINKS : "relates to"
    TICKETS ||--o{ TICKET_WATCHERS : "watched by"
    TICKETS ||--o{ SPRINT_TICKET_HISTORY : "stints in"
    TICKETS ||--o{ ATTACHMENTS : "has"
    COMMENTS ||--o{ COMMENTS : "one-level reply"
    COMMENTS ||--o{ ATTACHMENTS : "has"
    SPRINTS ||--o{ SPRINT_TICKET_HISTORY : "records"
    SPACES ||--o{ SPACE_MEMBERS : "grants"
    SPACES ||--o{ PAGES : "holds tree"
    PAGES ||--o{ PAGES : "nested parent"
    PAGES ||--o{ PAGE_VERSIONS : "immutable history"
    PAGES ||--o{ PAGE_DRAFTS : "current draft"
    PAGES ||--o{ PAGE_PERMISSIONS : "overrides access"
    PAGES ||--o{ PAGE_BACKLINKS : "derived links"
    PAGES ||--o{ PAGE_COMMENTS : "has threads"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ AI_CHATS : "owns privately"
```

### Table groups

| Domain | Schema file(s) | Representative tables |
| --- | --- | --- |
| Identity | `identity.ts` | `users`, `user_settings`, `sessions`, `login_codes`, `recovery_codes`, `invites`, `rate_limits` |
| Workspaces | `workspaces.ts`, `announcements.ts` | `workspaces`, `memberships`, `stars`, `announcements` |
| Projects | `projects.ts` | `projects`, `project_members`, `statuses`, `ticket_types`, `labels`, `project_fields`, `project_components`, `project_releases`, `project_templates`, `ticket_templates`, `saved_filters`, `api_tokens`, `integration_endpoints` |
| Tickets | `tickets.ts` | `tickets`, `ticket_events`, `ticket_links`, `ticket_watchers`, `ticket_labels`, `checklists`, `worklogs`, `baselines`, `ticket_dev_links` |
| Comments & attachments | `comments.ts`, `attachments.ts` | `comments`, `comment_reactions`, `attachments` |
| Sprints | `sprints.ts` | `sprints`, `sprint_ticket_history` |
| Wiki | `wiki.ts` | `spaces`, `space_members`, `pages`, `page_versions`, `page_drafts`, `page_comments`, `page_reactions`, `page_permissions`, `page_backlinks`, `page_labels`, `page_templates` |
| Meetings | `meetings.ts` | `meetings`, `meeting_attendees`, `meeting_action_items`, `meeting_reminders` |
| Notifications | `notifications.ts` | `notifications`, `notification_prefs` |
| AI | `ai.ts`, `ai-chat.ts` | `workspace_ai_settings`, `ai_chats`, `ai_chat_messages`, `ai_chat_folders`, `ai_chat_files`, `ai_chat_references` |
| Personal | `todos.ts`, `day-plan.ts`, `notes.ts` | `todos`, `work_plan_items`, `work_sessions`, `notes` |
| Feedback | `feedback.ts` | `feedback_posts`, `feedback_replies`, `feedback_votes`, `feedback_photos` |
| Admin / ops | `admin.ts`, `settings.ts`, `api.ts`, `import.ts` | `admin_audit`, `instance_settings`, `webhook_subscriptions`, `webhook_deliveries`, `automation_rules`, `integration_deliveries` |

`meetings.previous_meeting_id` (unique, set null on delete) links a meeting to the one it was created from, and `meetings.series_id` holds the id of the first meeting of that chain. Creating the next meeting never updates the source row. Unfinished, unconverted action items are copied with `carried_from_id` pointing at the original (unique); an original with a copy is read-only and left out of the counts. `completed_at` records items ticked off by hand.

## Conventions every service follows

| Concern | Rule |
| --- | --- |
| **Keys** | `uuid("id").primaryKey().defaultRandom()`; join tables use composite primary keys. Never serial/integer ids for public resources. |
| **Timestamps** | `timestamp(..., { withTimezone: true })` with `defaultNow()`; mutable tables carry `updated_at` maintained by `set_updated_at()` triggers. |
| **Emails** | `citext` custom type (`db/schema/citext.ts`), always lowercase. |
| **Rich text** | `jsonb` plus a plain-text twin (`description_text`, `body_text`, `content_text`) written in the **same transaction** for mentions, excerpts, notifications and search. |
| **Ordering** | `rank text COLLATE "C"` (`db/schema/rank.ts`) with `rankBetween()` from `fractional-indexing` (`lib/rank.ts`). |
| **Soft delete** | `tickets`, `comments`, `pages`, `page_comments`, `attachments`, `worklogs` use `deleted_at`; reads filter `isNull(deletedAt)`, app code never hard-deletes these rows. |
| **Foreign keys** | Author and actor references are `ON DELETE RESTRICT`; workspace/project children cascade. Users are deactivated, not deleted. |
| **Multi-row writes** | Service transactions: insert/update main row → write derived rows (`ticket_events`, `page_backlinks`, notifications) → commit. |

### Fractional ranking in action

`rankBetween(before, after)` calls `generateKeyBetween`, producing a lexicographic key between two neighbours (with `COLLATE "C"` so byte order is stable across locales). A drag updates **one row** and never renumbers a list.

```text
Initial ranks (ordered by rank ASC):
  A = "a0"      B = "a1"      C = "a2"

Move C between A and B → rankBetween("a0", "a1") = "a0V":
  A = "a0"      C = "a0V"     B = "a1"

Move a new item to the very start → rankBetween(null, "a0") = "a0..."
  Z = "a0..."   A = "a0"      C = "a0V"     B = "a1"

Invalid client ranks are rejected with isValidRank(); a move reads the
two neighbour ranks from the database, not from the client's rendered list.
```

This powers backlog ordering, board column order, notes drag-sort, to-dos, day-plan items and other ordered lists.

## Rules enforced by the database

Triggers and constraints are the last line of defence, independent of which route or script writes a row.

```mermaid
flowchart LR
    subgraph Identity["Identity & tenancy guards"]
        T1["memberships_no_system_admin"]
        T2["users_no_member_promotion"]
        T3["memberships_revoke_access"]
        T4["page_permissions_revoke_watch"]
    end
    subgraph Tickets["Ticket integrity"]
        T5["tickets_validate_parent<br/>tickets_validate_workspace"]
        T6["ticket_types_validate_children"]
        T7["tickets_resolved_at<br/>statuses_sync_resolved_at"]
        T8["ticket_labels_validate_project"]
        T9["canonical ordering CHECK<br/>for relates links"]
        T10["one active sprint per project<br/>(partial unique index)"]
        T11["attachment single-parent CHECK"]
    end
    subgraph Content["Content integrity"]
        T12["comments_validate_reply<br/>page_comments_validate_reply<br/>(max depth 1)"]
        T13["pages_validate_parent<br/>(page stays in its space tree)"]
        T14["sprint_ticket_history_live_ticket"]
        T15["notes_title_length_check"]
        T16["notes_set_updated_at<br/>(title/content only)"]
    end
    DB[("PostgreSQL triggers<br/>& CHECK constraints")]
    Identity --> DB
    Tickets --> DB
    Content --> DB
```

Notable behaviors:

- **Hierarchy integrity:** `tickets_validate_parent`, `ticket_types_validate_children` and `tickets_validate_workspace` enforce the `epic` / `epic_child` / `subtask` rules; `pages_validate_parent` keeps a wiki page inside its space's tree.
- **Resolution timestamps:** `tickets_resolved_at` and `statuses_sync_resolved_at` keep resolution state consistent with status category changes.
- **Thread depth:** `comments_validate_reply` and `page_comments_validate_reply` limit replies to one level.
- **Sprint history:** `sprint_ticket_history_live_ticket` protects historical stint rows; one active sprint per project is a partial unique index.
- **Notes:** `notes_set_updated_at` fires only on title or content changes, so drag-reordering does not change the displayed date or invalidate a pending save's `expectedUpdatedAt`.
- **Membership cleanup:** `memberships_revoke_access` and `page_permissions_revoke_watch` remove grants and watches when access is withdrawn.

## Search indexes and query rules

```mermaid
flowchart LR
    Q["User query<br/>'ENG-42' / 'billing bug' / '請求書'"] --> R{"Query shape?"}
    R -- "project key + number" --> K["Direct lookup<br/>(projects.key, tickets.number)"]
    R -- "Latin / general text" --> TSV["generated tsvector<br/>(simple config) + GIN index"]
    R -- "Japanese body" --> ILI["ILIKE fallback<br/>pg_trgm GIN index"]
    TSV --> SC["Filter conditions<br/>(workspace, project, ACL, status...)"]
    ILI --> SC
    K --> SC
    SC --> RES["Bounded result window<br/>permission-checked"]
```

- Generated `tsvector` columns with `simple` configuration and GIN indexes cover full-text search; `pg_trgm` indexes support substring / `ILIKE` matching including Japanese bodies; `citext` handles case-insensitive emails.
- Ticket keys such as `ENG-42` are resolved by direct lookup on `(project.key, number)`, **not** full-text search.
- Lists paginate by cursor on `(created_at, id)` or on `rank`, select only needed columns, and avoid N+1 with joins or Drizzle relational queries.
- Boards, backlog, tickets, epics and search use bounded windows (50 tickets per view; ~500 active tickets supported per project — archive completed work or split larger projects). See [09 — Search, navigation and UI](09-search-navigation-ui.md).

## Next

Core features begin with [05 — Tickets and collaboration](05-tickets-and-collaboration.md).
