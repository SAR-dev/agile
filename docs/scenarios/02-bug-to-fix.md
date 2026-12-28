# 02 — Bug to fix: triage, links and workflow

**Duration:** ~6 minutes · **Type:** Issue resolution life cycle · **Roles:** member, project lead

## The story

A customer reports a failing export. The team triages it, links the duplicate, discovers a blocked dependency, discusses it with a mention, logs time against the fix, and closes it with a clean activity trail.

## Before you record

1. Start from the base seed (`pnpm seed`); use project `DEMO`.
2. Create a workflow rule on `DEMO` requiring **Priority** to be set before a ticket moves to **In progress** (Project settings → Workflow).
3. Create ticket `Export fails on Japanese filenames` (Bug, Medium, 3 points) in the backlog.
4. Make sure `member@example.test` and `owner@example.test` are workspace members.

## Scene 1: The report arrives (0:00–1:00)

**Screen:** Triage queue (or create via the API/keyboard).

**Do**
1. Create an intake ticket: `CSV export mojibake for 日本語 titles`, Bug, High.
2. Show it waiting in **Triage** with a brief description of the symptom.
3. Click **Accept** to board it into `DEMO`.

**Say:** "New issues can arrive through triage. Accepting one promotes it to a real ticket in the project without losing the report."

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
1. Try moving the ticket to **In progress** with Priority unset — show the rule's validation message.
2. Set Priority to **High** and move it to **In progress**.
3. Pin the diagnostic comment as the summary thread.

**Say:** "Workflow rules stop incomplete work from advancing. The pinned summary means nobody has to scroll the whole thread to find the diagnosis."

## Scene 5: Work and time (4:00–5:00)

**Screen:** Ticket detail → Time tracking.

**Do**
1. Log 1h 30m of work against the fix and add a short note.
2. Attach a sample CSV that reproduces the bug.
3. Move the ticket to **Done** (after unblocking or overriding as lead), and show `resolved_at` in the activity trail.

**Say:** "Time, files and status changes all become part of the ticket's history, so the report at the end of the month adds up without guesswork."

## Scene 6: Look back (5:00–6:00)

**Screen:** Activity feed, then search.

**Do**
1. Open home/project **Activity** and show the sequence of events (skip pinned/close noise as designed).
2. Search for `mojibake` and jump straight back to the ticket from the command palette (`⌘K`).

**Say:** "Every step is traceable, and search finds the ticket by its title even months later."

## Expected results

- Triage accept creates a real `DEMO-*` ticket; duplicate and blocked relations exist as ticket links.
- Mention creates a notification for `member@example.test` via the worker.
- Workflow rule blocks the transition until Priority is set.
- Worklog shows 1h 30m; attachment is permission-checked; Done sets `resolved_at`.
- Activity feed and `⌘K` search both surface the ticket.

## Feature combinations exercised

Triage · ticket links & blocking · mentions & notifications · comment threads & pinning · workflow rules · worklogs · attachments · activity feed · global search.
