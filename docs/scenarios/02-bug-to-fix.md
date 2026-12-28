# 02 — Bug to fix: triage, links and workflow

**Duration:** ~6 minutes · **Type:** Issue resolution life cycle · **Roles:** member, project lead

## The story

A customer reports a failing export. The team triages it, links the duplicate, discovers a blocked dependency, discusses it with a mention, logs time against the fix, and closes it with a clean activity trail.

## Before you record

1. Start from the base seed (`pnpm seed`); use project `DEMO`.
2. Configure status transitions for the **Bug** type (Workspace settings → Ticket types → **Status transitions**): allow `To do → In progress` with **Assignee** required, and allow `In progress → Done` at the same time, or the close in Scene 5 is refused. (Required fields are title, description, assignee, start/due date, estimate and labels only — Priority is always set by default and cannot be required.)
3. Create ticket `Export fails on Japanese filenames` (Bug, Medium, 3 points) in the backlog.
4. Make sure `member@example.test` and `owner@example.test` are workspace members.

## Scene 1: The report arrives (0:00–1:00)

**Screen:** Triage queue (or create via the API/keyboard).

**Do**
1. Intake is API-only (UI/keyboard creation never queues): enable the **Triage queue** toggle in Project settings, mint a write token (Workspace settings → API tokens), and `POST /api/v1/workspaces/demo/projects/DEMO/tickets` with `{title: "CSV export mojibake for 日本語 titles", type: "bug", priority: "high", description}`.
2. Show it waiting in **Triage** (key/title/created only — the queue row shows no description; open the ticket for the symptom text).
3. Click **Accept** to board it into `DEMO`.

**Say:** "New issues can arrive through triage via the API. Accepting one promotes it to a real ticket in the project without losing the report."

## Scene 2: Deduplicate and relate (1:00–2:00)

**Screen:** Ticket detail of the accepted bug.

**Do**
1. Open **Linked tickets** and link it as *duplicates* `Export fails on Japanese filenames`.
2. Link a second ticket as *is blocked by* `Set up the demo workspace`.
3. Show the **Blocked** badge on the card when you return to the board.

**Say:** "Links keep the graph honest: one duplicate, one real dependency. The blocked badge makes the dependency visible everywhere the ticket appears."

## Scene 3: Discussion with a mention (2:00–3:00)

**Screen:** Ticket comments.

**Do**
1. Write a comment: `@member@example.test can you reproduce with a UTF-8 BOM?`
2. Show the mention notification in `member@example.test`'s bell and inbox (switch session).
3. Reply one level, add a reaction, then close the thread; reopen it by replying.

**Say:** "The conversation lives on the ticket. Mentions reach the right person in-app and by email, and finished threads can be closed without losing them."

## Scene 4: Workflow enforcement (3:00–4:00)

**Screen:** Ticket fields.

**Do**
1. Try moving the ticket to **In progress** while unassigned — show the rule's validation message ("This transition requires a value for: …").
2. Assign `member@example.test` and move it to **In progress**.
3. Pin the diagnostic comment as the summary thread.

**Say:** "Workflow rules stop incomplete work from advancing. The pinned summary means nobody has to scroll the whole thread to find the diagnosis."

## Scene 5: Work and time (4:00–5:00)

**Screen:** Ticket detail → Time tracking.

**Do**
1. Log 1h 30m of work against the fix and add a short note.
2. Attach a sample CSV that reproduces the bug.
3. Move the ticket to **Done** (after unblocking, or with a lead's **Move anyway** override), and show the **Resolved \<date>** line in the ticket fields plus the status change in Activity.

**Say:** "Time, files and status changes all become part of the ticket's history, so the report at the end of the month adds up without guesswork."

## Scene 6: Look back (5:00–6:00)

**Screen:** Activity feed, then search.

**Do**
1. Open home **Activity** (`/w/demo?view=activity`) and show the sequence of events (skip pinned/close noise as designed; there is no separate project Activity view).
2. Search for `mojibake` and jump straight back to the ticket from the command palette (`⌘K`).

**Say:** "Every step is traceable, and search finds the ticket by its title even months later."

## Expected results

- Triage accept creates a real `DEMO-*` ticket; duplicate and blocked relations exist as ticket links.
- Mention creates a notification for `member@example.test` via the worker.
- Workflow rule blocks the transition until the required assignee is set (Priority cannot be a required field — it always has a value).
- Worklog shows 1h 30m; attachment is permission-checked; Done populates `resolved_at`, shown as "Resolved \<date>" on the ticket.
- Activity feed and `⌘K` search both surface the ticket.

## Feature combinations exercised

Triage · ticket links & blocking · mentions & notifications · comment threads & pinning · workflow rules · worklogs · attachments · activity feed · global search.

## Known errors / corrections (QA 2026-12-28)

- No app bugs found; the script's setup was wrong in three places. **Priority cannot be a transition-required field** — the required-field list is title, description, assignee, start/due date, estimate and labels, and Priority always has a value (`NOT NULL DEFAULT medium`), so Scene 4 now gates on **assignee** (and the Bug type also needs an `In progress → Done` edge or Scene 5 is refused). **Triage intake is API-only**: UI/keyboard creation never queues; enable the Triage toggle and mint a write token first. The queue row shows no description, and `resolved_at` surfaces as a "Resolved <date>" field line (plus a status-change activity event), not as text in Activity. Steps above have been corrected.
