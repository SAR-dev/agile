# 16 — Moving a ticket across projects

**Duration:** ~5 minutes · **Type:** Cross-project lifecycle · **Roles:** workspace owner, project lead

## The story

A ticket is filed in the wrong project. A lead moves it (with its subtasks) to the right project, sees the renumbering, label/custom-field mapping, sprint history cleanup and link preservation, and checks that permissions and search follow the ticket to its new home.

## Before you record

1. Start from the base seed (`pnpm seed`); workspace `demo`, projects `DEMO` and a second project `WEB` (create it if absent).
2. Sign in as `owner@example.test` (workspace owner, implicit lead of both projects).
3. Create a label `regression` in `WEB` so a same-named label can carry over on the move.

## Scene 1: Build a ticket with history (0:00–1:30)

**Screen:** `DEMO` backlog → `DEMO-*` ticket.

**Do**
1. Create a story `Export button misaligned` with estimate **3 points** and assignee `Demo Member`; add the label `regression` (create it in `DEMO` too if needed).
2. Add a subtask `Check mobile breakpoints` under it, and a comment with a mention `@member@example.test`.
3. Add the story to an active sprint, start the sprint, and log `45m` of work on it.
4. Link it as *relates to* `DEMO-2` ("Set up the demo workspace").

**Say:** "A real ticket accumulates a parent, children, labels, sprint history, links, comments and time — moving it has to keep the graph consistent."

## Scene 2: Move to project (1:30–3:00)

**Screen:** Ticket detail → **More ticket actions** → **Move to project…**.

**Do**
1. Open **Move to project…**, choose `WEB`, and confirm **Move ticket**.
2. Show the toast `Moved to WEB-…`, the new key in the URL, and that the old `DEMO-*` key no longer resolves.
3. Show its subtask moved too with a new `WEB-*` key and the same parent, while a root parent (if any) stays behind in `DEMO`.
4. Show the `regression` label carried over by name and that sprint, release and component were cleared.

**Say:** "The ticket and its whole subtree get fresh numbers in the target project, labels that exist there follow by name, and sprint/release/component attachments are cleared so history stays clean."

## Scene 3: History, links and permissions (3:00–4:30)

**Screen:** Moved ticket → Activity, Linked tickets; `member@example.test` session.

**Do**
1. Show Activity records the move, comment, worklog and link events on the new key.
2. Show the *relates to* link to `DEMO-2` still works across projects, and global search finds the ticket under `WEB`.
3. Restrict `DEMO` (project settings) and switch to `member@example.test`: show they can still open the moved ticket in `WEB` but no longer open `DEMO-2`.
4. Attempt to move a **subtask by itself**: show the refusal ("Subtasks move with their parent — move the parent ticket instead").

**Say:** "Links and history cross project boundaries, access follows the ticket's current project, and the hierarchy rule prevents subtasks from being orphaned."

## Scene 4: Sprint history after the move (4:30–5:00)

**Screen:** Source sprint report & Sprints page.

**Do**
1. Open the source sprint's report: show the moved ticket recorded as a *left/removed* history row rather than silently vanishing from the sprint's past.
2. Show the target project's backlog now lists the moved ticket and its subtask.

**Say:** "Even when a ticket leaves mid-sprint, the sprint's history still reflects what was committed and what left."

## Expected results

- Root and subtree receive new `WEB-*` numbers with parent/subtask links intact.
- Labels present in the target project carry over by name; sprint, release and component are cleared.
- Old key 404s; cross-project links, comments, worklogs and activity survive; search follows the new key.
- Standalone subtask move is refused; source sprint history records the departure.

## Feature combinations exercised

Ticket move · hierarchy & subtrees · key allocation · label/custom-field mapping · sprint history · cross-project links · project restrictions · search.

## Known errors / corrections (QA 2026-12-28)

None found on the first execution; see [14](14-full-scenario-qa-run.md) for the execution log.
