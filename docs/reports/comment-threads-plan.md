# Comment threads: close/reopen, a pinned summary, and activity entries

Plan for keeping discussions in issues from getting lost. Two features, one migration:

1. **Close a thread** so it leaves the default view, with a quiet "N threads closed" line to bring it back.
2. **Pin one summary comment per issue** at the top of the discussion.

Every close, reopen, pin and unpin is also written to the issue's **activity list**, so it is always possible to see who did it, to which thread, and when.

## Where we are today

| Area | Today |
| --- | --- |
| Issue comments (`comments`) | Threaded (one reply level), reactions, mentions, pagination. No resolve, no pin. |
| Wiki page comments (`page_comments`) | Already have `resolved_at` / `resolved_by`, a Resolve/Reopen action and a show-thread toggle (`components/wiki/page-comments.tsx`, `lib/wiki/page-comments.ts`). This is the pattern to mirror. |
| Activity | `issue_events` + `issue_event_type` enum, worded in `components/issues/issue-activity.ts`, grouped by `activity-groups.ts`, paged through `lib/issues/read-model-detail.ts`. |
| Mock API | `lib/mock/types.ts` mirrors the client comment shape, so it must follow every shape change. |

## UX

### Close a thread

- Root comment action: **Close thread** / **Reopen thread**. Replies have no such action.
- A closed thread is hidden by default and rendered muted ("Closed" label) when shown.
- At the end of the discussion, one quiet disclosure: **"N threads closed"** with a chevron. Expanding it shows the closed threads, each with **Reopen**.
- Closing a thread that is pinned also unpins it (two activity entries: unpin, close).
- Wiki comments keep their existing resolve UI; bringing the same collapsed summary there is a follow-up, not part of this change.

### Pin a summary

- Root comment action: **Pin as summary** / **Unpin**.
- At most one pinned comment per issue; pinning another moves the pin.
- The pinned comment renders at the top in a tinted block with a "Pinned" label, and is excluded from the normal thread list.
- The pinned comment can be edited like any comment; the pin stays.

### Activity

New `issue_events` rows, written in the same transaction as the change:

| Type | Sentence |
| --- | --- |
| `comment_resolved` | closed a comment thread |
| `comment_reopened` | reopened a comment thread |
| `comment_pinned` | pinned a comment as the summary |
| `comment_unpinned` | unpinned the summary comment |

- The actor is `issue_events.actor_id`; the time is `created_at`; the thread is `payload.commentId`.
- The activity row resolves a short excerpt of the comment at read time (workspace-scoped). A soft-deleted comment shows a generic label, so deleted text is never persisted into the activity log.
- `comment_resolved` / `comment_reopened` / pinned entries are `standalone` (never folded into a same-person edit group).

## Data model (one migration, 0034)

In `comments` (issue comments only; wiki comments already have theirs):

```
resolved_at  timestamptz
resolved_by  uuid references users(id) on delete set null
pinned_at    timestamptz
pinned_by    uuid references users(id) on delete set null
```

- Partial unique index: one live pin per issue
  `unique (issue_id) where pinned_at is not null and deleted_at is null`.
- New enum values on `issue_event_type`: `comment_resolved`, `comment_reopened`, `comment_pinned`, `comment_unpinned` (`ALTER TYPE ... ADD VALUE`; follow the pattern of migration 0032, which added `automation`).
- No new index for resolve: the existing root-page index still serves reads; collapsing happens in the UI after the page is loaded.

## Backend

- `lib/comments/mutations.ts`
  - `resolve(ctx, workspaceId, key, commentId, resolved)`: top-level roots only (reject replies like `resolvePageComment`), workspace-scoped through `issueByKey`, sets or clears both columns and inserts the activity event in one transaction.
  - `pin(ctx, workspaceId, key, commentId, pinned)`: same shape; pinning clears any other pin for the issue in the same transaction.
- `lib/comments/read-model.ts`: `CommentNode` gains `resolvedAt`, `resolvedBy` (id + name), `pinned`. `pinnedForIssue()` returns the pinned node; `comments.list` includes it on the first page so an old pinned comment is never missed by pagination.
- `app/actions/comments.ts`: `comments.resolve` and `comments.pin` through `defineAction`, schemas in `lib/comments/schemas.ts`.
- Permissions (`assertCan`):
  - Close/reopen: `issue:comment` (anyone who can comment).
  - Pin/unpin: `issue:edit` (issue editors).
- Cross-workspace access returns not found, as with every other comment action.

## UI

- `components/issues/comment-item.tsx`: add Close/Reopen and Pin/Unpin to the root comment's action menu; pass `resolvedLabel` / `muted` (already supported by `CommentRow`).
- `components/comments/`: a `ClosedThreadsSummary` disclosure ("N threads closed") reused by issues (and later wiki).
- Pinned block: `CommentRow` with a tinted wrapper and "Pinned" label at the top of the discussion list.
- `components/issues/issue-activity.ts`: word the four new event types.
- `messages/en.json` + `messages/ja.json`: all new strings.

## Mock API

- `lib/mock/types.ts`: add `resolvedAt` / `pinned` to the mirrored comment shape.
- `lib/mock/data/issues.ts`: one closed thread and one pinned comment fixture.
- Keep the mock read-only: no mock endpoint for resolving or pinning.

## Docs

- `docs/user-guide.md` comments section (+ `docs/ja/user-guide.md`, then `pnpm docs:stamp`).
- `docs/features.md` one line about closing threads and pinning a summary.

## Tests

- Integration (`tests/comments/comments.test.ts`):
  - Close and reopen a root; `resolved_at`/`resolved_by` set and cleared.
  - A reply cannot be closed.
  - One pin per issue: pinning a second moves it; closing a pinned thread unpins.
  - An activity row is written for each change with the right actor, type and `commentId` payload.
  - Authorization matrix: unauthenticated, other workspace (not found, nothing written), member, owner.
- Activity wording: unit test for the new event types, including the deleted-comment fallback.
- Component: "N threads closed" collapses and expands; the pinned row renders once at the top.
- Update the comments e2e spec if visible text changes.
- Full check: `pnpm biome ci .`, `pnpm tsc --noEmit`, `pnpm vitest run`, migrations and health scripts.

## Decisions (proposed defaults, confirm before implementation)

| Question | Proposed |
| --- | --- |
| Who can close a thread? | Anyone with `issue:comment` |
| Who can pin? | Anyone with `issue:edit` |
| Collapsed display | One global "N threads closed" disclosure |
| Second pin | Moves the pin to the new comment |
| Closing a pinned thread | Unpins it |
| Wiki comments | Keep their current UI; adopt the summary later |

## Commit plan

1. `feat(comments): close and reopen issue comment threads` (schema + migration + actions + UI + activity + i18n + tests)
2. `feat(comments): pin one summary comment per issue` (same areas)
3. `docs: document closed threads and the pinned summary` (mock fixtures with the matching feature commit)
