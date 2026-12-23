# Comment threads: close/reopen, a pinned summary, and activity entries

Plan for keeping discussions from getting lost, in **both** issue comments and wiki page comments. Two features, one migration:

1. **Close a thread** so it leaves the default view, with a quiet "N threads closed" line to bring it back.
2. **Pin one summary comment per conversation** at the top of the discussion.

Every close, reopen, pin and unpin is also attributable: who did it, to which thread, and when.

## Where we are today

| Area | Today |
| --- | --- |
| Issue comments (`comments`) | Threaded (one reply level), reactions, mentions, pagination. No resolve, no pin. |
| Wiki page comments (`page_comments`) | Already have `resolved_at` / `resolved_by`, a Resolve/Reopen action and a show-thread toggle (`components/wiki/page-comments.tsx`, `lib/wiki/page-comments.ts`). No pin, no collapsed summary. |
| Activity | `issue_events` + `issue_event_type` enum, worded in `components/issues/issue-activity.ts`, grouped by `activity-groups.ts`, paged through `lib/issues/read-model-detail.ts`. Wiki has no activity timeline. |
| Mock API | `lib/mock/types.ts` mirrors the client comment shapes, so it must follow every shape change. |

## UX (identical on both surfaces)

The same components live in `components/comments/` and are used by issue comments and wiki comments.

### Close a thread

- Root comment action: **Close thread** / **Reopen thread**. Replies have no such action.
- A closed thread is hidden by default and rendered muted ("Closed" label) when shown.
- At the end of the discussion, one quiet disclosure: **"N threads closed"** with a chevron. Expanding it shows the closed threads, each with **Reopen**.
- A closed thread header shows **"Closed by <name> · <time>"** so the record is visible on the wiki too, which has no activity list.
- Closing a thread that is pinned also unpins it.

### Pin a summary

- Root comment action: **Pin as summary** / **Unpin**.
- At most one pinned comment per issue and per wiki page; pinning another moves the pin.
- The pinned comment renders at the top in a tinted block with a "Pinned" label, and is excluded from the normal thread list.
- The pinned comment can be edited like any comment; the pin stays.

## Activity

### Issues

New `issue_events` rows, written in the same transaction as the change:

| Type | Sentence |
| --- | --- |
| `comment_resolved` | closed a comment thread |
| `comment_reopened` | reopened a comment thread |
| `comment_pinned` | pinned a comment as the summary |
| `comment_unpinned` | unpinned the summary comment |

- The actor is `issue_events.actor_id`; the time is `created_at`; the thread is `payload.commentId`.
- The activity row resolves a short excerpt of the comment at read time (workspace-scoped). A soft-deleted comment shows a generic label, so deleted text is never persisted into the activity log.
- These entries are `standalone` (never folded into a same-person edit group).

### Wiki

There is no page activity timeline today. The closed/pinned thread itself carries `resolved_by` / `pinned_by` and the timestamp, shown as "Closed by <name> · <time>" (and "Pinned by …"). A page activity list would be a separate feature; this plan does not invent one.

## Data model (one migration, 0034)

In `comments`:

```
resolved_at  timestamptz
resolved_by  uuid references users(id) on delete set null
pinned_at    timestamptz
pinned_by    uuid references users(id) on delete set null
```

In `page_comments` (resolve exists already):

```
pinned_at    timestamptz
pinned_by    uuid references users(id) on delete set null
```

- Partial unique indexes: one live pin per issue and one per page
  `unique (issue_id) where pinned_at is not null and deleted_at is null`
  `unique (page_id) where pinned_at is not null and deleted_at is null`.
- New enum values on `issue_event_type`: `comment_resolved`, `comment_reopened`, `comment_pinned`, `comment_unpinned` (`ALTER TYPE ... ADD VALUE`; follow migration 0032, which added `automation`).
- No new index for resolve: the existing comment indexes still serve reads; collapsing happens in the UI after the page loads.

## Backend

- `lib/comments/mutations.ts`
  - `resolve(ctx, workspaceId, key, commentId, resolved)`: top-level roots only (reject replies), workspace-scoped through `issueByKey`, sets or clears both columns and inserts the activity event in one transaction.
  - `pin(ctx, workspaceId, key, commentId, pinned)`: same shape; pinning clears any other pin for the issue in the same transaction.
- `lib/wiki/page-comments.ts`
  - Keep `resolvePageComment`; extend it to share the same permission rule as issues (see below).
  - Add `pinPageComment` with the same one-pin rule and the same record fields.
- `lib/comments/read-model.ts`: `CommentNode` gains `resolvedAt`, `resolvedBy` (id + name), `pinned`. `pinnedForIssue()` returns the pinned node; `comments.list` includes it on the first page so an old pinned comment is never missed by pagination. Wiki comment reads return the same fields.
- `app/actions/comments.ts`: `comments.resolve` and `comments.pin` through `defineAction`, schemas in `lib/comments/schemas.ts`; `app/actions/wiki-comments.ts`: `wiki.pinComment` (resolve exists).
- Permissions:
  - Proposed unified rule: the thread author may always close/reopen their own thread; anyone else needs a manager role.
  - Issues: `issue:edit` for managers (today all members pass it; project roles can narrow it).
  - Wiki: the existing rule, author or space admin (`space:access`), stays.
  - Pin: managers only (`issue:edit` / `space:access`).
- Cross-workspace access returns not found, as with every other comment action.

## UI

- Shared in `components/comments/`: `ClosedThreadsSummary` ("N threads closed"), `PinnedComment`, and the close/pin actions for `CommentRow`.
- `components/issues/comment-item.tsx` and `components/wiki/page-comments.tsx` both render the shared pieces; the wiki's existing resolve toggle is replaced by the shared summary (same behavior, one implementation).
- `components/issues/issue-activity.ts`: word the four new event types.
- `messages/en.json` + `messages/ja.json`: all new strings.

## Mock API

- `lib/mock/types.ts`: add `resolvedAt` / `pinned` to the mirrored issue and page comment shapes.
- One closed thread and one pinned comment fixture for issues, and the same for wiki comments if the mock serves them.
- The mock stays read-only: no endpoint for resolving or pinning.

## Docs

- `docs/user-guide.md` comments section (+ `docs/ja/user-guide.md`, then `pnpm docs:stamp`).
- `docs/features.md` one line about closing threads and pinning a summary.

## Tests

- Integration (`tests/comments/comments.test.ts`, `tests/wiki/wiki.test.ts`):
  - Close and reopen a root; the columns are set and cleared; the author and a manager can do it, an outsider cannot.
  - A reply cannot be closed.
  - One pin per issue/page: pinning a second moves it; closing a pinned thread unpins.
  - Activity rows (issues) are written with the right actor, type and `commentId` payload; wiki threads carry `resolved_by`/`pinned_by`.
  - Authorization matrix on both surfaces: unauthenticated, other workspace (not found, nothing written), member, owner.
- Activity wording: unit test for the new event types, including the deleted-comment fallback.
- Component: "N threads closed" collapses and expands on both surfaces; the pinned row renders once at the top.
- Update the comments e2e spec if visible text changes.
- Full check: `pnpm biome ci .`, `pnpm tsc --noEmit`, `pnpm vitest run`, migrations and health scripts.

## Decisions (proposed defaults, confirm before implementation)

| Question | Proposed |
| --- | --- |
| Who can close a thread? | Author always; otherwise a manager (`issue:edit` on issues, space admin on wiki) |
| Who can pin? | Managers only |
| Collapsed display | One global "N threads closed" disclosure |
| Second pin | Moves the pin to the new comment |
| Closing a pinned thread | Unpins it |
| Wiki activity | Inline "Closed by … · time"; no page activity list in this change |

## Commit plan

1. `feat(comments): close and reopen comment threads on issues and wiki pages` (schema + migration + shared UI + tests)
2. `feat(comments): pin one summary comment per issue and wiki page`
3. `feat(activity): record thread close/reopen and pin changes` (issue events + wording)
4. `docs: document closed threads and the pinned summary`
