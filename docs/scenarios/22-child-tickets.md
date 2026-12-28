# 22 — Child tickets and hierarchy rules

**Duration:** ~6 minutes · **Type:** Hierarchy & progress life cycle · **Roles:** project lead, workspace member

## The story

A team builds a story with subtasks, watches progress roll up, tries illegal parent types and cycles, moves a whole subtree between projects, and checks that archiving a parent enforces its children first.

## Before you record

1. Start from the base seed (`pnpm seed`); workspace `demo`, projects `DEMO` and `WEB`.
2. Sign in as `owner@example.test` (workspace owner / project lead).
3. Ensure the workspace has the default types: **Story** (`epic_child`), **Task** (`epic_child`), **Subtask** (`subtask`), **Epic** (`none`) and **Bug**.

## Scene 1: Build a two-level hierarchy (0:00–1:30)

**Screen:** `DEMO` backlog → ticket detail → **Child tickets**.

**Do**
1. Create a Story `Build CSV export` in `DEMO` (estimate 5, in an active sprint if present).
2. Use **Add child ticket** to create two Subtasks: `Write serializer` and `Verify UTF-8 BOM`; show each gets a `DEMO-*` key with its **Parent** field set to the story, and the story's *Child tickets* header shows `0/2 done`.
3. Show the child list is flat (direct children) and the subtasks appear in order.

**Say:** "Child tickets are real tickets linked by a parent pointer: they have their own keys, estimates and status, while the parent shows their live progress."

## Scene 2: Progress, sprint and status inheritance (1:30–3:00)

**Screen:** Story detail, board and Epics view.

**Do**
1. Move both subtasks to **Done**; show the parent progress becomes `2/2 done` and Activity records each status change.
2. Create a new subtask while the parent is in a sprint; show the child inherits the parent's sprint automatically.
3. Try creating a Subtask with **no parent** and a Task under a Subtask; show both are rejected (`Subtask needs a parent`, `Invalid parent type for this ticket`).
4. Try setting the Story's parent to one of its own subtasks; show `Parent cycle detected` / `Invalid parent type for this ticket`.

**Say:** "Type rules keep the hierarchy sensible: subtasks always belong to a story or task, cannot nest under another subtask, and a parent chain can never loop."

## Scene 3: Moving and cloning a subtree (3:00–4:30)

**Screen:** `DEMO` board / ticket header → **More ticket actions**.

**Do**
1. Use **Move to project…** on the Story to move it (and both subtasks) to `WEB`; show all three get fresh `WEB-*` numbers with their parent links intact and sprint cleared.
2. Try moving one Subtask by itself: show the refusal (`Subtasks move with their parent — move the parent ticket instead`).
3. Use **Clone** on a parent with children; show the clone resets status, skips comments and does not silently duplicate children as orphaned rows.

**Say:** "A subtree moves as one unit with fresh keys and cleared sprint/release/component fields, while a lone subtask cannot be torn away from its parent."

## Scene 4: Archive guard and depth limit (4:30–5:30)

**Screen:** Parent ticket → **More ticket actions → Archive ticket**.

**Do**
1. Try archiving a parent that still has live subtasks; show the guard naming the child count (`subtasks must be archived or moved first`).
2. Archive/move the children first, then archive the parent; restore each from Trash and show parent links are preserved.
3. Show the parent chain depth is capped (20 levels) and cannot be exceeded by re-parenting a whole subtree.

**Say:** "Archiving refuses to orphan subtasks — you settle the children first, then the parent — and the same validation protects the maximum hierarchy depth."

## Expected results

- Adding child tickets sets parent links, shows flat direct children and rolls up done/total progress.
- Subtasks inherit the parent's sprint; type, parent-required and cycle rules are enforced.
- Cross-project move carries the whole subtree with new keys and intact parent pointers; standalone subtask move is refused.
- Archiving a parent with live subtasks is refused; depth limit holds.

## Feature combinations exercised

Subtasks · parent/child hierarchy · type parentRule · progress rollup · sprint inheritance · cycle & depth checks · cross-project subtree move · clone · archive guard · restore.

## Known errors / corrections (QA 2026-12-28)

None found on the first execution; see the QA log for the exact checks run.
