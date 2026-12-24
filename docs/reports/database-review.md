# Database design and query review

**Repository:** SAR-dev/agile, branch `develop` (HEAD `f79123ae`)
**Date:** 24 December 2026

## Summary

The design is solid: UUID keys, consistent `timestamptz`, partial unique indexes for "only one" rules, soft delete, triggers for hierarchy rules, and careful locking in issue creation and sprint start/completion.

The main problems are places where application rules and database rules disagree, and a few queries that stop working well on large or unusual data.

| # | Finding | Severity | Evidence |
|---|---|---|---|
| 1 | Deleting a parent issue makes its children uneditable | High | Reproduced in app code |
| 2 | Removing a member makes their assigned issues uneditable | High | Reproduced in app code |
| 3 | Database caps attachments at 25 MiB, app allows up to 1 GiB | High | SQL reproduced, app limit read from code |
| 4 | Type change can leave an invalid hierarchy | High | Reproduced in app code |
| 5 | Duplicate ranks: restore collides, paging skips issues | High | Reproduced in app code |
| 6 | Search cannot use its GIN indexes | Medium | `EXPLAIN ANALYZE` |
| 7 | Concurrent re-parenting can create a cycle | Medium | SQL reproduced, no lock in app code |
| 8 | No tenant or project consistency constraints | Medium | SQL reproduced |
| 9 | No index for the "last rank" lookup | Medium | `EXPLAIN ANALYZE` |
| 10 | `LIKE` wildcards not escaped | Low | Reproduced in app code |
| 11 | Page tree and version pointers weakly guarded | Low | SQL reproduced |
| 12 | Missing foreign key indexes | Low | Catalog query |
| 13 | No retention for growing tables | Low | Code search |
| 14 | N+1 query loops | Low | Code reading |
| 15 | Smaller design points | Low | Code reading |

"Reproduced in app code" means the real service functions were run against PostgreSQL 16 with all migrations applied.

---

## High severity

### 1. Children of a deleted parent cannot be edited

`update()` in `lib/issues/update.ts` calls `validateParent()` on every edit, even when the parent is not changing. `validateParent()` only accepts parents with `deleted_at IS NULL`. `archive()` soft-deletes the parent and leaves `parent_id` on the children.

**Result:** delete an epic, then rename or move one of its stories:

```
REJECTED: Parent must be in the same project
```

**Fix:** validate the parent only when `parentId` or `type` changes.

```ts
if (input.parentId !== undefined || input.type !== undefined) {
  await validateParent(tx, effectiveType, parentId, project.id, issue.id);
}
```

Also decide what deletion should do with children: block it, detach them (not valid for subtasks), or delete them together.

### 2. Issues assigned to a removed member cannot be edited

The same pattern applies to `validateRefs()`, which receives the existing `assigneeId` on every update. `removeMember()` and leaving a workspace delete the membership but do not unassign issues.

**Result:** renaming such an issue fails with `Assignee must be a workspace member`.

**Fix:** pass only changed references to `validateRefs()`. Optionally unassign open issues when a member is removed.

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

### 4. Changing an issue's type ignores its children

`validateParent()` checks only upward, and the `issues_validate_parent` trigger checks only the row being changed. A story with a subtask can be changed to an epic, which leaves a subtask directly under an epic. Later edits to that subtask will then fail validation.

**Fix:** when `type_id` changes, check that all live children are still allowed under the new type, in both the service and the trigger. Lock the parent row while checking.

### 5. Duplicate ranks

`create()` finds the last rank among non-deleted issues only. So:

1. Create A and B.
2. Delete B.
3. Create C. It gets B's old rank.
4. Restore B. B and C now both have rank `a1`.

This has two effects:

- **Paging loses rows.** `listIssues` orders by `(rank, id)` but the `before` cursor filters on `rank` alone. With three issues and a page size of 1, only two were returned across the pages.
- **Reordering can fail.** `rankBetween("a1", "a1")` throws, so a drop between the two tied cards cannot be computed.

Client-supplied ranks on update are only checked for format, so concurrent drags can also create ties.

**Fix:**
- Include deleted rows when reading the last rank.
- Make the cursor composite: `(rank, id) < (beforeRank, beforeId)`.
- Repair existing ties, then consider `UNIQUE (project_id, rank)`. It would need a retry on conflict for moves.

---

## Medium severity

### 6. Search scans every issue

`issueMatchSql()` in `lib/search/service.ts` combines the full-text and trigram conditions with `p.key || '-' || i.number ILIKE ...` in one `OR`. That last branch depends on the joined `projects` table and has no index, so PostgreSQL cannot combine the GIN indexes.

Measured on about 100,000 issues with a term that matches nothing, with sequential scans disabled to show the best available plan:

| Query | Plan | Time |
|---|---|---|
| With the key branch | All rows read, GIN indexes unused | 287 ms |
| Without it | `BitmapOr` over three GIN indexes | 0.18 ms |

With default planner settings and `LIMIT 20`, the planner still chose a sequential scan without the key branch. Retest with realistic data after the change. `listIssues` search has the same pattern, plus a label subquery.

**Fix:** parse keys such as `ENG-42` separately and look them up by `(project key, number)`. Keep the text search free of join columns, or combine separate queries with `UNION`.

Related: terms shorter than three characters get little or no help from trigram indexes. This matters for Japanese, where two-character words are common.

### 7. Concurrent re-parenting can create a cycle

`validateParent()` reads ancestors without a lock. Two transactions setting A→B and B→A at the same time can both succeed; this was reproduced with raw SQL. It applies to issue types with the `any` parent rule. The ancestor walk also stops silently after 20 levels.

**Fix:** take a per-project advisory lock before validating (`movePage` already locks for this reason), and reject chains that exceed the depth limit.

### 8. The database does not enforce tenant or project consistency

All of these were accepted by direct SQL:

- An issue with a status, type and sprint from another workspace or project
- A label from another project on an issue
- A space linked to a project in another workspace

The service layer does check sprint, release, component and label scope. The risk is in importers, scripts, seeds and future code paths.

**Fix:** use composite foreign keys where practical.

```sql
ALTER TABLE sprints ADD CONSTRAINT sprints_id_project_uq UNIQUE (id, project_id);
ALTER TABLE issues ADD CONSTRAINT issues_sprint_same_project
  FOREIGN KEY (sprint_id, project_id) REFERENCES sprints (id, project_id)
  ON DELETE SET NULL (sprint_id);
```

Apply the same to releases and components. Status and type need either a `workspace_id` column on `issues` or a trigger. Check for bad rows before adding constraints, and check how cross-project issue moves behave with them.

### 9. Finding the last rank sorts the whole project

`create()` and `move()` run `ORDER BY rank DESC, id DESC LIMIT 1` while holding the project row lock. The existing `(project_id, sprint_id, rank)` index cannot serve this order.

| 100,000 issues | Time |
|---|---|
| Current | 32 ms |
| With the index below | 0.04 ms |

```sql
CREATE INDEX issues_project_rank_idx ON issues (project_id, rank DESC, id DESC);
```

Leave it non-partial so it still serves the query after the fix in finding 5. On a large live table, build it with `CONCURRENTLY`, outside a transaction.

---

## Low severity

### 10. Unescaped wildcards

`search/service.ts`, `issues/read-model-list.ts`, `issues/links.ts` and others build `%${term}%` directly. Searching for `%` matches everything. This is not SQL injection, since values are parameterised. `likePattern()` already exists twice in `lib/wiki`; move it to one shared helper and use it everywhere.

### 11. Page integrity

- The database accepts A → B → A page cycles. `movePage` does guard against this.
- `pages.current_version_id` can point to another page's version. A composite foreign key on `(current_version_id, id)` would stop it.
- Changing `statuses.category` by direct SQL leaves `issues.resolved_at` stale. The service updates it correctly, so only scripts are affected.

### 12. Foreign keys without any index

Worth adding, because they are used in cascades or lookups: `pages.parent_id`, `page_comments.parent_comment_id`, `meetings.agenda_page_id`, `meeting_action_items.issue_id`, `automation_runs.issue_id`, `status_transitions.from_status_id` and `to_status_id`, `notifications.workspace_id`, `saved_filters.project_id`.

Several others have only partial indexes (for example `attachments ... WHERE deleted_at IS NULL`), which do not cover cascades. Most user-reference columns can stay unindexed, since users are deactivated rather than deleted.

### 13. Tables that only grow

No cleanup was found for `notifications`, `issue_events`, `webhook_deliveries` or `automation_runs`. Set retention periods for all except `issue_events`, which is history you probably want to keep.

Cleanup logic also exists twice, in `worker.js` and `lib/jobs/cleanup.ts`, so the two can drift apart.

### 14. N+1 query loops

- Sprint completion runs one `UPDATE` per issue, then records each rollover separately (`sprints/lifecycle.ts`). Use set-based statements.
- Page mention notifications load context and membership once per mentioned user (`lib/mentions.ts`). Batch them.

### 15. Smaller design points

- `notifications.issue_id`, `comment_id`, `page_id` and `page_comment_id` have no foreign keys, so they can dangle.
- `mentions`, `stars`, `todos` and `work_plan_items` use polymorphic references. This is deliberate in places, but check that orphans are filtered or cleaned.
- `rank` is nullable on statuses, issue types, project fields and pages. Make it `NOT NULL` after a backfill.
- `meetings.kind`, `import_runs.status` and `processing_status` are free text in places where the rest of the schema mostly uses enums or checks. Add checks to the first two.
- A comment in `sprints.ts` says the open history index is per `(sprint, issue)`, but it is unique per issue. Fix the comment.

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
SELECT project_id, rank, count(*) FROM issues GROUP BY 1, 2 HAVING count(*) > 1;

-- Live children of deleted parents
SELECT c.id FROM issues c JOIN issues p ON p.id = c.parent_id
WHERE p.deleted_at IS NOT NULL AND c.deleted_at IS NULL;

-- Invalid hierarchy
SELECT c.id FROM issues c
JOIN issue_types ct ON ct.id = c.type_id
JOIN issues p ON p.id = c.parent_id
JOIN issue_types pt ON pt.id = p.type_id
WHERE (ct.parent_rule = 'subtask' AND pt.parent_rule <> 'epic_child')
   OR (ct.parent_rule = 'epic_child' AND pt.parent_rule <> 'none');
```

## Scope and limits

- The schema and migrations were read in full. Queries were reviewed by pattern search and by reading the main issue, search, sprint and cleanup paths, not all 178 files that touch the database.
- Performance figures come from synthetic data on a local machine. Treat them as relative.
- No production data or query statistics were available. `pg_stat_statements` would show which queries matter most.
- The full existing test suite was not run.
- No repository files were changed. The fixes above have not been implemented or tested.
