# Comment threads: close/reopen, a pinned summary, and activity entries

> **Development-phase data policy:** **No database backfill is required.** The product is still in the development phase: schema and terminology changes are applied destructively with fresh migrations and seed, and no data migration from old names, dual-write period or backwards-compatibility aliases are provided. Any older development database should be dropped and re-migrated rather than upgraded in place.


Plan for keeping discussions from getting lost, in **both** ticket comments and wiki page comments.

1. **Close a thread** so it leaves the default view, with a quiet "N threads closed" line to bring it back.
2. **Pin one summary comment per conversation** at the top of the discussion.

Every close, reopen, pin and unpin records who did it and when.

## Where we are today

| Area | Today |
| --- | --- |
| Ticket comments (`comments`) | One reply level, reactions, mentions, keyset paging of 20 roots, `?comment=` focus. Deleted roots stay as tombstones. No resolve, no pin. |
| Wiki comments (`page_comments`) | `resolved_at` / `resolved_by`, Resolve/Reopen, show-thread toggle. 20 roots per page. Deleted roots are not returned. No pin. |
| Shapes | `CommentData` (`lib/comments/types.ts`), `CommentNode` (read model), `PageCommentView` (wiki, only `resolved: boolean`), mirrored for tickets in `lib/mock/types.ts`. |
| Activity | `ticket_events`, worded in `ticket-activity.ts`. The home and project "recent activity" feeds read the same table **without a type filter**. |
| Permissions | `ticket:edit` is allowed to every member except project viewers. Wiki resolve: author, or space admin. |

## Behaviour (identical on both surfaces)

### Close a thread

- Root comments only: **Close thread** / **Reopen thread**.
- Closed threads are not in the default list. One disclosure at the end, **"N threads closed"**, loads them, muted, each with **Reopen**.
- A closed thread shows **"Closed by <name> · <time>"**.
- **Replying to a closed thread reopens it** (records a reopen). A reply must never land somewhere nobody looks.
- A `?comment=` link to a closed thread, or to a reply in one, expands the disclosure and scrolls to it.
- Closing a pinned thread unpins it.

### Pin a summary

- Root comments only: **Pin as summary** / **Unpin**. A closed thread must be reopened first.
- One pin per ticket and per page. Pinning another moves it.
- The pinned thread renders once, at the top, with its replies, a "Pinned" label and "Pinned by <name> · <time>".
- Editing keeps the pin. Deleting the comment clears it.

## Design rules

**Filtering happens in the database, not in the UI.** Collapsing after a page loads would make the count cover only the loaded 20 roots, and a page of closed threads would look empty. So:

- The default root list is `resolved_at is null and pinned_at is null`.
- The first page also returns `closedCount` and `pinned` (or null).
- Closed roots are a separate paged read, fetched when the disclosure opens.
- Paging cursors apply within one list (open or closed).

**Changes are idempotent.** Update only when the state actually differs (`where resolved_at is null` to close). A repeat click writes no event and does not overwrite who closed it.

**Pinning is serialised.** Lock the ticket or page row (`for update`), clear the old pin, set the new one. Without the lock, two simultaneous pins hit the unique index and one user gets an error.

**Writes need a write action.** `ticketByKey` currently accepts only `ticket:view` and `ticket:comment`. Widen it, and assert a write action for every mutation so a read-scoped token cannot close or pin.

## Permissions

| Action | Tickets | Wiki |
| --- | --- | --- |
| Close / reopen own thread | Author with `ticket:comment` | Author |
| Close / reopen others' | `ticket:edit` | Space admin (`space:access`) |
| Pin / unpin | `ticket:edit` | Space admin |
| Reopen by replying | Anyone who can reply | Anyone who can reply |

Note: on tickets, `ticket:edit` means **any project member except viewers**, not only managers. If pinning should be restricted to project leads, that needs a new rule (see decisions).

## Data model (migration 0034)

`comments`: `resolved_at`, `resolved_by`, `pinned_at`, `pinned_by` (users, `on delete set null`).
`page_comments`: `pinned_at`, `pinned_by`.

- Unique `(ticket_id)` and `(page_id)` where `pinned_at is not null and deleted_at is null`.
- Partial index for closed roots: `(ticket_id | page_id, created_at desc, id desc)` where `resolved_at is not null and parent_comment_id is null`.
- Check constraints: `pinned_at` and `resolved_at` only where `parent_comment_id is null`.
- `ticket_event_type` gains `comment_resolved`, `comment_reopened`, `comment_pinned`, `comment_unpinned`.

## Activity

| Type | Sentence |
| --- | --- |
| `comment_resolved` | closed a comment thread |
| `comment_reopened` | reopened a comment thread |
| `comment_pinned` | pinned a comment as the summary |
| `comment_unpinned` | unpinned the summary comment |

- Written in the same transaction as the change, with `payload.commentId`. Entries are `standalone`.
- A move of the pin writes one `comment_pinned`. Closing a pinned thread writes `comment_resolved` only.
- The excerpt is resolved at read time; a deleted comment shows a generic label.
- **Home and project feeds exclude these four types**, so tidying a discussion does not push real work out of the last 10 entries.
- No notifications and no automation triggers.
- The wiki has no activity list; the "Closed by" and "Pinned by" lines are its record.

## Phases

Each phase can be merged and released on its own. Run `pnpm biome ci .`, `pnpm tsc --noEmit` and the phase's tests before moving on.

### Phase 1: close/reopen, server side

- Migration 0034 (all columns, indexes, constraints and enum values).
- `resolve()` in `lib/comments/mutations.ts`; extend `resolvePageComment` to be idempotent.
- Reply-reopens in `create()` and `addPageComment`, inside the insert transaction.
- Read models: open-only default list, `closedCount`, closed-list read, `resolvedAt` / `resolvedBy {id,name}` on all shapes; focus handling for closed threads (the wiki has no server-side focus today, so add it).
- Schemas and actions (`comments.resolve`).
- Ticket activity wording (en + ja) and the feed filter, so no event ever renders as "updated".

**Done when:** integration tests cover close/reopen, repeat calls, reply rejected, reply-reopens, permission matrix, other workspace, read-scoped token, and a count over more than 20 threads.

### Phase 2: close/reopen, UI

- `ClosedThreadsSummary` in `components/comments/`, used by both surfaces.
- Close/Reopen menu action and "Closed by" line.
- Replace the wiki's in-place show-thread toggle with the shared disclosure.
- Keep inline-anchored wiki comments reachable: clicking the anchor of a closed thread expands it.

**Done when:** component tests cover expand/collapse and deep links; checked by keyboard, in Japanese and at phone width.

### Phase 3: pin, server side

- `pin()` and `pinPageComment` with the row lock.
- `pinned` on the first page; excluded from both root lists.
- Close unpins; delete clears the pin (both delete functions).
- `comment_pinned` / `comment_unpinned` wording.

**Done when:** tests cover moving the pin, two concurrent pins, pinning a closed or deleted comment (rejected), and an old pinned comment appearing on page one.

### Phase 4: pin, UI

- `PinnedComment` block and Pin/Unpin menu action on both surfaces.
- After pin or unpin, refresh the client list so the thread never shows twice.

**Done when:** component tests show one copy of the pinned thread, including after "Show older comments".

### Phase 5: mock, docs, end to end

- `lib/mock/types.ts` and ticket fixtures: one closed, one pinned. The mock stays read-only and serves no wiki comments.
- `docs/user-guide.md`, `docs/ja/user-guide.md` (`pnpm docs:stamp`), `docs/features.md`.
- One e2e path per surface: pin, close, reply to reopen.
- Full `pnpm vitest run`, migration and health scripts.

### Phase 6: animated homepage section

Starts only after Phases 1 to 4 are released, so the page never shows something people cannot use.

**Where:** a `discussions` story in the landing page, after `wiki`.

- `components/marketing/story.tsx`: add `"discussions"` to `IDS` and `WITH_BEFORE`.
- `components/marketing/story-scenes.tsx`: add a `Discussions` scene and `discussions: { scene: Discussions, last: 6, marks: [2, 4] }` to `SCENES`.

| Step | What the scene shows | Lit caption |
| --- | --- | --- |
| 0 | Three open threads on a ticket | 1 |
| 1 | **Pin as summary** is pressed on the decision | 1 |
| 2 | It moves to the top in a tinted "Pinned" block | 2 |
| 3 | **Close thread** is pressed on two finished threads | 2 |
| 4 | They fold into "2 threads closed" | 3 |
| 5 | The line opens and shows "Closed by Sam Lee" | 3 |
| 6 | It folds again: the summary and one open thread remain | 3 |

Copy (`landing.story.discussions`, plus sample comment text under `landing.story.scene`):

| Key | English | Japanese |
| --- | --- | --- |
| `title` | Find the decision without rereading the thread | スレッドを読み返さずに、決定事項がわかる |
| `description` | Works on ticket comments and wiki pages. | チケットのコメントと Wiki ページで使えます。 |
| `before` | Without it: you scroll through every reply to find what was agreed. | これがないと：合意した内容を探して、返信をすべて読むことになります。 |
| `cards.one.title` | Pin the summary | まとめを固定する |
| `cards.two.title` | Close finished threads | 終わったスレッドを閉じる |
| `cards.three.title` | Bring them back anytime | いつでも再表示できる |

Rules, the same as the other scenes:

- Driven by `useStory`, one `step` in, no timers of its own. The pause button and reduced motion then work unchanged; step 6 is the still frame.
- Decorative (`aria-hidden`); the heading and captions carry the meaning.
- Reuse the product's `Lozenge`, `UserAvatar` and labels, with no data fetching.
- No layout jump: the scene keeps one height as threads fold.

**Done when:** `e2e/marketing.spec.ts` checks the heading and the three captions; English and Japanese keys match; checked at 390 px with no sideways scroll, with reduced motion, and with a short recording attached to the PR.

## Decisions to confirm before Phase 1

| Question | Proposed |
| --- | --- |
| Does a reply reopen a closed thread? | Yes |
| Who can pin on tickets? | Anyone with `ticket:edit` (all non-viewer members) |
| Can a closed thread be pinned? | No, reopen first |
| Show these events in home and project feeds? | No, ticket activity only |
| Collapsed display | One "N threads closed" line per discussion |

## Out of scope

A wiki page activity list, several pins, closing replies, bulk close, and automatic closing.
