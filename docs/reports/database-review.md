# Database design and query review

> **Development-phase data policy:** **No database backfill is required.** The product is still in the development phase: schema and terminology changes are applied destructively with fresh migrations and seed, and no data migration from old names, dual-write period or backwards-compatibility aliases are provided. Any older development database should be dropped and re-migrated rather than upgraded in place.


**Repository:** SAR-dev/agile, branch `develop` (originally reviewed at `f79123ae`; status spot-checked at `abb04fcc` on 25 December 2026)
**Date:** 24 December 2026

**Status:** findings 1, 2 and 3 are fixed in code (3 by migration `0039_raise_attachment_size_cap`). Deleting a parent is now decided: a ticket with live subtasks cannot be archived, and its other children are detached (`lib/tickets/archive.ts`). New findings N1 and N2 are also fixed (migrations `0040` and `0041`); removal unassigns open tickets and keeps the assignee on done ones.

**Status (25 December 2026):** findings 4–9, N3, N4 and N6 are fixed (migration `0043_db_review_guards`); see "Resolution of 4–9 and N3–N6" at the end. N5 was already fixed by the security follow-ups.

**Re-audit (25 December 2026):** **All review findings are fixed** with no regressions: 1–15 and N1–N10. Migration `0044` closes the departure/ACL watcher gap (security S3 residual, N7); migration `0045` adds page hierarchy/version/status-category guards, foreign-key and retention indexes, notification FKs, `NOT NULL` ranks, CHECK constraints, `search_path` pins, and consistent `deleted_at` parent checks; `lib/like.ts` escapes every `LIKE` pattern; retention cleanup has one shared source (`lib/jobs/cleanup-sql.mjs`); sprint history, mentions, coalescing, transitions, page ACLs, `movePage` and `updateType` are locked/batched/cycle-safe. Polymorphic references are filtered on read by design. The open design question about deleting a parent has since been decided: a ticket with live subtasks cannot be archived, and its other children are detached (`lib/tickets/archive.ts`).

## Summary

The design is solid: UUID keys, consistent `timestamptz`, partial unique indexes for "only one" rules, soft delete, triggers for hierarchy rules, and careful locking in ticket creation and sprint start/completion.

The main problems are places where application rules and database rules disagree, and a few queries that stop working well on large or unusual data.

| # | Finding | Severity | Evidence | Status |
|---|---|---|---|---|
| 1 | Deleting a parent ticket makes its children uneditable | High | Reproduced in app code | Fixed |
| 2 | Removing a member makes their assigned tickets uneditable | High | Reproduced in app code | Fixed |
| 3 | Database caps attachments at 25 MiB, app allows up to 1 GiB | High | SQL reproduced, app limit read from code | Fixed |
| 4 | Type change can leave an invalid hierarchy | High | Reproduced in app code | Fixed |
| 5 | Duplicate ranks: restore collides, paging skips tickets | High | Reproduced in app code | Fixed |
| 6 | Search cannot use its GIN indexes | Medium | `EXPLAIN ANALYZE` | Fixed |
| 7 | Concurrent re-parenting can create a cycle | Medium | SQL reproduced, no lock in app code | Fixed |
| 8 | No tenant or project consistency constraints | Medium | SQL reproduced | Fixed |
| 9 | No index for the "last rank" lookup | Medium | `EXPLAIN ANALYZE` | Fixed |
| 10 | `LIKE` wildcards not escaped | Low | Reproduced in app code | Fixed |
| 11 | Page tree and version pointers weakly guarded | Low | SQL reproduced | Fixed |
| 12 | Missing foreign key indexes | Low | Catalog query | Fixed |
| 13 | No retention for growing tables | Low | Code search | Fixed |
| 14 | N+1 query loops | Low | Code reading | Fixed |
| 15 | Smaller design points | Low | Code reading | Fixed |

"Reproduced in app code" means the real service functions were run against PostgreSQL 16 with all migrations applied.

---

## High severity

### 1. Children of a deleted parent cannot be edited

`update()` in `lib/tickets/update.ts` calls `validateParent()` on every edit, even when the parent is not changing. `validateParent()` only accepts parents with `deleted_at IS NULL`. `archive()` soft-deletes the parent and leaves `parent_id` on the children.

**Result:** delete an epic, then rename or move one of its stories:

```
REJECTED: Parent must be in the same project
```

**Fix:** validate the parent only when `parentId` or `type` changes.

```ts
if (input.parentId !== undefined || input.type !== undefined) {
  await validateParent(tx, effectiveType, parentId, project.id, ticket.id);
}
```

Decided: a ticket with live subtasks cannot be archived, and its other children are detached (`lib/tickets/archive.ts`).

### 2. Tickets assigned to a removed member cannot be edited

The same pattern applies to `validateRefs()`, which receives the existing `assigneeId` on every update. `removeMember()` and leaving a workspace delete the membership but do not unassign tickets.

**Result:** renaming such an ticket fails with `Assignee must be a workspace member`.

**Fix:** pass only changed references to `validateRefs()`. Optionally unassign open tickets when a member is removed.

### 3. Attachment size limit conflicts with configuration

`0002_custom_objects.sql` defines:

```sql
CHECK (size_bytes <= 26214400)  -- attachments_size_cap_check
```

The admin upload settings accept up to 1 GiB per context and per file kind (`uploadBytesSchema`, `ABSOLUTE_MAX_FILE_SIZE_BYTES`). Once an admin raises a limit above 25 MiB, app validation passes and the insert fails on the constraint. A 40 MiB insert was rejected in testing.

**Fix:** in a new migration, raise the cap to the absolute ceiling.

```sql
ALTER TABLE attachments DROP CONSTRAINT attachments_size_cap_check;
ALTER TABLE attachments ADD CONSTRAINT attachments_size_cap_check
  CHECK (size_bytes <= 1073741824);
```

### 4. Changing an ticket's type ignores its children

`validateParent()` checks only upward, and the `tickets_validate_parent` trigger checks only the row being changed. A story with a subtask can be changed to an epic, which leaves a subtask directly under an epic. Later edits to that subtask will then fail validation.

**Fix:** when `type_id` changes, check that all live children are still allowed under the new type, in both the service and the trigger. Lock the parent row while checking.

### 5. Duplicate ranks

`create()` finds the last rank among non-deleted tickets only. So:

1. Create A and B.
2. Delete B.
3. Create C. It gets B's old rank.
4. Restore B. B and C now both have rank `a1`.

This has two effects:

- **Paging loses rows.** `listTickets` orders by `(rank, id)` but the `before` cursor filters on `rank` alone. With three tickets and a page size of 1, only two were returned across the pages.
- **Reordering can fail.** `rankBetween("a1", "a1")` throws, so a drop between the two tied cards cannot be computed.

Client-supplied ranks on update are only checked for format, so concurrent drags can also create ties.

**Fix:**
- Include deleted rows when reading the last rank.
- Make the cursor composite: `(rank, id) < (beforeRank, beforeId)`.
- Repair existing ties, then consider `UNIQUE (project_id, rank)`. It would need a retry on conflict for moves.

---

## Medium severity

### 6. Search scans every ticket

`ticketMatchSql()` in `lib/search/service.ts` combines the full-text and trigram conditions with `p.key || '-' || i.number ILIKE ...` in one `OR`. That last branch depends on the joined `projects` table and has no index, so PostgreSQL cannot combine the GIN indexes.

Measured on about 100,000 tickets with a term that matches nothing, with sequential scans disabled to show the best available plan:

| Query | Plan | Time |
|---|---|---|
| With the key branch | All rows read, GIN indexes unused | 287 ms |
| Without it | `BitmapOr` over three GIN indexes | 0.18 ms |

With default planner settings and `LIMIT 20`, the planner still chose a sequential scan without the key branch. Retest with realistic data after the change. `listTickets` search has the same pattern, plus a label subquery.

**Fix:** parse keys such as `ENG-42` separately and look them up by `(project key, number)`. Keep the text search free of join columns, or combine separate queries with `UNION`.

Related: terms shorter than three characters get little or no help from trigram indexes. This matters for Japanese, where two-character words are common.

### 7. Concurrent re-parenting can create a cycle

`validateParent()` reads ancestors without a lock. Two transactions setting A→B and B→A at the same time can both succeed; this was reproduced with raw SQL. It applies to ticket types with the `any` parent rule. The ancestor walk also stops silently after 20 levels.

**Fix:** take a per-project advisory lock before validating (`movePage` already locks for this reason), and reject chains that exceed the depth limit.

### 8. The database does not enforce tenant or project consistency

All of these were accepted by direct SQL:

- An ticket with a status, type and sprint from another workspace or project
- A label from another project on an ticket
- A space linked to a project in another workspace

The service layer does check sprint, release, component and label scope. The risk is in importers, scripts, seeds and future code paths.

**Fix:** use composite foreign keys where practical.

```sql
ALTER TABLE sprints ADD CONSTRAINT sprints_id_project_uq UNIQUE (id, project_id);
ALTER TABLE tickets ADD CONSTRAINT tickets_sprint_same_project
  FOREIGN KEY (sprint_id, project_id) REFERENCES sprints (id, project_id)
  ON DELETE SET NULL (sprint_id);
```

Apply the same to releases and components. Status and type need either a `workspace_id` column on `tickets` or a trigger. Check for bad rows before adding constraints, and check how cross-project ticket moves behave with them.

### 9. Finding the last rank sorts the whole project

`create()` and `move()` run `ORDER BY rank DESC, id DESC LIMIT 1` while holding the project row lock. The existing `(project_id, sprint_id, rank)` index cannot serve this order.

| 100,000 tickets | Time |
|---|---|
| Current | 32 ms |
| With the index below | 0.04 ms |

```sql
CREATE INDEX tickets_project_rank_idx ON tickets (project_id, rank DESC, id DESC);
```

Leave it non-partial so it still serves the query after the fix in finding 5. On a large live table, build it with `CONCURRENTLY`, outside a transaction.

---

## Low severity

### 10. Unescaped wildcards

`search/service.ts`, `tickets/read-model-list.ts`, `tickets/links.ts` and others build `%${term}%` directly. Searching for `%` matches everything. This is not SQL injection, since values are parameterised. `likePattern()` already exists twice in `lib/wiki`; move it to one shared helper and use it everywhere.

### 11. Page integrity

- The database accepts A → B → A page cycles. `movePage` does guard against this.
- `pages.current_version_id` can point to another page's version. A composite foreign key on `(current_version_id, id)` would stop it.
- Changing `statuses.category` by direct SQL leaves `tickets.resolved_at` stale. The service updates it correctly, so only scripts are affected.

### 12. Foreign keys without any index

Worth adding, because they are used in cascades or lookups: `pages.parent_id`, `page_comments.parent_comment_id`, `meetings.agenda_page_id`, `meeting_action_items.ticket_id`, `automation_runs.ticket_id`, `status_transitions.from_status_id` and `to_status_id`, `notifications.workspace_id`, `saved_filters.project_id`.

Several others have only partial indexes (for example `attachments ... WHERE deleted_at IS NULL`), which do not cover cascades. Most user-reference columns can stay unindexed, since users are deactivated rather than deleted.

### 13. Tables that only grow

No cleanup was found for `notifications`, `ticket_events`, `webhook_deliveries` or `automation_runs`. Set retention periods for all except `ticket_events`, which is history you probably want to keep.

Cleanup logic also exists twice, in `worker.js` and `lib/jobs/cleanup.ts`, so the two can drift apart.

### 14. N+1 query loops

- Sprint completion runs one `UPDATE` per ticket, then records each rollover separately (`sprints/lifecycle.ts`). Use set-based statements.
- Page mention notifications load context and membership once per mentioned user (`lib/mentions.ts`). Batch them.

### 15. Smaller design points

- `notifications.ticket_id`, `comment_id`, `page_id` and `page_comment_id` have no foreign keys, so they can dangle.
- `mentions`, `stars`, `todos` and `work_plan_items` use polymorphic references. This is deliberate in places, but check that orphans are filtered or cleaned.
- `rank` is nullable on statuses, ticket types, project fields and pages. Make it `NOT NULL` after a backfill.
- `meetings.kind`, `import_runs.status` and `processing_status` are free text in places where the rest of the schema mostly uses enums or checks. Add checks to the first two.
- A comment in `sprints.ts` says the open history index is per `(sprint, ticket)`, but it is unique per ticket. Fix the comment.

---

## Suggested order of work

1. **Now:** findings 1, 2 and 3. They are small changes that fix user-facing failures.
2. **Next:** findings 4, 5 and 9, including a one-off repair of existing data.
3. **Then:** findings 6, 7 and 10.
4. **Planned migration:** findings 8, 11 and 12.
5. **Housekeeping:** findings 13 to 15.

Check existing data before repairing it:

```sql
-- Duplicate ranks
SELECT project_id, rank, count(*) FROM tickets GROUP BY 1, 2 HAVING count(*) > 1;

-- Live children of deleted parents
SELECT c.id FROM tickets c JOIN tickets p ON p.id = c.parent_id
WHERE p.deleted_at IS NOT NULL AND c.deleted_at IS NULL;

-- Invalid hierarchy
SELECT c.id FROM tickets c
JOIN ticket_types ct ON ct.id = c.type_id
JOIN tickets p ON p.id = c.parent_id
JOIN ticket_types pt ON pt.id = p.type_id
WHERE (ct.parent_rule = 'subtask' AND pt.parent_rule <> 'epic_child')
   OR (ct.parent_rule = 'epic_child' AND pt.parent_rule <> 'none');
```

## Scope and limits

- The schema and migrations were read in full. Queries were reviewed by pattern search and by reading the main ticket, search, sprint and cleanup paths, not all 178 files that touch the database.
- Performance figures come from synthetic data on a local machine. Treat them as relative.
- No production data or query statistics were available. `pg_stat_statements` would show which queries matter most.
- The full existing test suite was not run.
- The original review changed no repository files. The fixes came later; see the status notes at the top.

---

## Deep verification update (2026-12-24, HEAD `0e105857`)

All 15 findings were re-checked against the current code and all 38 migrations, plus an additional sweep for concurrency, locking, rank allocation and migration hazards. No application code was changed.

### Corrections to the original findings

- **Finding 5 (duplicate ranks): partially accurate.** Duplicate ranks and `rankBetween("a1","a1")` throwing are real (`lib/tickets/create.ts:122-129`, `lib/tickets/move.ts:108-113`, `lib/tickets/update.ts:449`, `lib/tickets/read-model-list.ts:133`). However the "paging skips rows" branch is **dead code**: `filters.before` is never set by any caller in `lib/` or `app/`. The active `listTicketsPage` cursor is **already composite** `(rank, id) < (beforeRank, beforeId)` at `lib/tickets/read-model-list.ts:189-192` with codec `lib/tickets/pagination.ts:57-58,82-85`. Client-supplied ranks on update are still checked only for format (`lib/tickets/update.ts:51`).
- **Finding 12:** `status_transitions.from_status_id` **is** covered as the trailing column of `(type_id, from_status_id)` (`0001:1115`); only `to_status_id` is truly unindexed. All other listed missing indexes confirmed.
- **Finding 15:** `attachments.processing_status` **does** have a CHECK (`0012:2`), as do `automation_runs.status` (`0001:108`) and `webhook_deliveries.status` (`0001:159`); `tickets.rank` is **already `NOT NULL`** (`0001:395`, `db/schema/tickets.ts:66`). Nullable ranks remain on `statuses`, `ticket_types`, `project_fields`, `pages`. The stale schema comment pointing to nonexistent `0002_search.sql` appears at both `db/schema/sprints.ts:51` and `db/schema/workspaces.ts:63`.
- **Finding 3:** `0002_custom_objects.sql:144` caps `size_bytes <= 26214400` (25 MiB) while `lib/images/context.ts:18` / `lib/attachments/schemas.ts:11` allow up to 1 GiB — still unfixed; directly relevant to copying attachments in the ticket/wiki management proposal.

### New findings

| # | Severity | Finding & evidence |
|---|---|---|
| N1 | **High** | Security S2/S3 overlap: `removeMember`/`leaveWorkspace` (`lib/workspaces/service.ts:248,259`) and `cli.js:345-347` do not delete `page_permissions`, `page_watchers`, `space_watchers`, `ticket_watchers` or ticket assignees; `resolvePageAccess` (`lib/wiki/shared.ts:122-127`) and `lib/search/service.ts:260` consult `page_permissions` directly. No DB constraint links grant rows to `memberships` (`0001:961-962,984-985,999-1000`). Fix: transactional cleanup in every removal path + explicit `projects.restricted` flag. |
| N2 | **High** | Soft-deleting an ticket leaves `sprint_ticket_history` rows permanently open: `archive()` (`lib/tickets/update.ts:358-364`) sets `deletedAt` without `recordSprintLeave()`; `completeSprint` filters `isNull(I.deletedAt)` (`lib/sprints/lifecycle.ts:206-210`), so history rows never get an `outcome`; `loadSprintScope` reloads history-referenced tickets ignoring `deleted_at` (`lib/sprints/scope.ts:83-92`). Fix: call `recordSprintLeave` in `archive()`, resync on restore, and add a trigger rejecting open history for deleted tickets. |
| N3 | Medium | `validateRefs` (`lib/tickets/validate.ts:114-123`) and parent sprint inheritance (`lib/tickets/create.ts:132-136`) never check `sprints.state`; tickets can be assigned to completed or planned sprints (only `lib/tickets/clone.ts:36-40` checks). |
| N4 | Medium | `completeSprint` claims the sprint row (`lib/sprints/lifecycle.ts:178-183`) but snapshots members and writes history without the per-ticket `sprint-history:${ticketId}` advisory lock used by `recordSprintJoin` (`lib/sprints/history.ts:12`), so a concurrent `update()` (`lib/tickets/update.ts:191-199`) can corrupt history/outcomes. |
| N5 | Medium | `lib/permissions/ctx.ts:80-86` computes `restrictedProjects` by joining all `project_members` rows across the user's workspaces with no user predicate, scanning every project membership on every request. Fix: drive from `projects_workspace_idx` with `EXISTS` against the `project_members` PK prefix. |
| N6 | Low/Medium | Other rank allocators include deleted rows or omit locks: `lib/import/jira-writer/write-ticket.ts:66-77`, `lib/import/import-confluence.ts:171-178`, `lib/meetings/action-items.ts:24-35,105-177`; no unique rank on `(meeting_id, rank)` or `(space_id, parent_id, rank)`. |
| N7 | Low | Unlocked read-then-write patterns: notification coalescing (`lib/notifications/bus.ts:186-225`), status transition delete+insert (`lib/workspaces/transitions.ts:105-110`), page ACL delete+insert (`lib/wiki/page-acl.ts:54-60`). Fix with per-key advisory locks or a coalesce unique index. |
| N8 | Low | Migration hazards: `migrate.js:23-26` runs every migration in a transaction, so finding 9's `CREATE INDEX CONCURRENTLY` cannot be a numbered migration (needs out-of-band two-phase build); `0037_admin_no_memberships.sql:16-49` trigger functions omit `SET search_path TO 'pg_catalog', 'public'` (unlike 0002); `0011_meeting_rank_collate.sql:1` and `0029_freezing_maelstrom.sql:1` rewrite whole tables under `ACCESS EXCLUSIVE`. |
| N9 | Low | `movePage`'s `isAncestorOf` CTE (`lib/wiki/pages.ts:264-284`) uses `UNION ALL` with no cycle/depth guard (DB trigger `0002:115-137` has no cycle check); legacy cycles cause infinite recursion. Compare `lib/tickets/read-model-list.ts:67-77` using `UNION`. |
| N10 | Low | `updateType` (`lib/workspaces/ticket-types.ts:163-198`) checks tickets of the type against their parents but not existing children of tickets of that type; `:174` ignores `parent.deleted_at`. Companion to finding 4 from the other direction. |

### Cross-references

- Security audit S2/S3 correspond to N1 and are fixed; `docs/reports/ticket-wiki-management.md` is a separate feature proposal with its own High blockers.
- Verification here was static (code + migrations); the isolated test Postgres was not running during the sweep, so EXPLAIN/timing numbers in findings 6 and 9 remain from the original synthetic-data run.

---

## Resolution of 4–9 and N3–N6 (2026-12-25)

| # | Resolution |
|---|---|
| 4 | Type changes check live children in the service and in `tickets_validate_parent`. Restore rechecks the parent. |
| 5 | New ranks count deleted rows. A tied client rank or restored rank gets a free one. `?before=` accepts `beforeId` (the cursor was reachable through the REST API, so it was not dead code). |
| 6 | Full keys are looked up by project key and number; no search branch uses a joined column. Partial keys no longer match. |
| 7 | Per-project advisory lock, cycle check and depth limit of 20 in the service and the trigger. |
| 8 | Composite foreign keys for sprint, release, component and space; triggers for status, type and labels. |
| 9 | `tickets_project_rank_idx`. |
| N3 | Completed sprints cannot receive tickets or be inherited. Planned sprints stay allowed, for sprint planning. |
| N4 | Sprint completion takes the per-ticket history locks and row locks before its snapshot. |
| N5 | No change needed: `lib/permissions/ctx.ts` reads `projects.restricted`. |
| N6 | Importers, wiki pages and meeting action items lock and count deleted rows. No unique rank constraint was added. |

Measured on 100,000 synthetic tickets, with a term that matches nothing:

| Query | Time |
|---|---|
| Last rank, with the new index | 0.05 ms |
| Old search (key branch), sequential scans disabled | 48 ms |
| New search, default planner settings (sequential scan) | 27 ms |
| New search, `random_page_cost = 1.1` (`BitmapOr` over the GIN indexes) | 3.6 ms |

On SSD storage, consider `random_page_cost = 1.1`. Terms under three characters still get little help from trigram indexes. Findings 10–15 and N7–N10 were not part of this change.
