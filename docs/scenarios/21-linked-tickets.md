# 21 — Linked tickets and the blocking graph

**Duration:** ~6 minutes · **Type:** Ticket graph life cycle · **Roles:** workspace owner, project lead, member

## The story

A team links tickets as duplicates, dependencies and related work, sees the Blocked badge on the board, tries to close a blocked ticket (including a lead's override), checks that cycles are refused, removes a link, and verifies cross-project visibility and activity history.

## Before you record

1. Start from the base seed (`pnpm seed`); workspace `demo`, project `DEMO` and second project `WEB`.
2. Have `owner@example.test` (lead) and `member@example.test` sessions ready.
3. Create three tickets in `DEMO`: `Export button misaligned`, `Fix CSV encoding`, `Update export docs`, plus one in `WEB`.

## Scene 1: Create all five relations (0:00–2:00)

**Screen:** Ticket detail → **Linked tickets** → **Link ticket**.

**Do**
1. On `Export button misaligned`, link `Fix CSV encoding` as **is blocked by**; show the toast `Tickets linked` and the *Blocked by* section.
2. Link `Export button misaligned` as **duplicates** an older bug, and **relates to** `Update export docs`; show every inverse relation also appears on the target ticket (e.g. *is duplicated by*, *blocks*).
3. Link `Export button misaligned` **relates to** the ticket in `WEB` (cross-project); show the link works when both projects are readable.
4. Try linking a ticket to itself and adding the same relation twice; show both are rejected with validation messages.

**Say:** "Links are stored as a directed graph with canonical inverses: a duplicate shows on both sides, a dependency names its blocker, and relations can cross project boundaries."

## Scene 2: Blocked badge and transition enforcement (2:00–3:30)

**Screen:** `DEMO` board, ticket detail.

**Do**
1. On the board, show the **Blocked** badge on `Export button misaligned` while its blocker is open.
2. As `member@example.test`, try moving `Export button misaligned` to **Done**: show the blocked dialog (`blockedTransitionBody`) refusing the move.
3. As `owner@example.test` (project lead), choose **Move anyway**; show the status changes to Done and the override is recorded in Activity.
4. Move the blocker to Done, and show the Blocked badge clears when the link is removed via the **Remove link to …** button (removal is immediate, no confirmation dialog).

**Say:** "Blocking is enforced on the blocked ticket entering a done-category status. Ordinary members are stopped; a project lead can override explicitly, and the history keeps that decision."

## Scene 3: Cycle prevention (3:30–4:30)

**Screen:** Linked tickets.

**Do**
1. With `B blocks A` and `A blocks C` already in place, try to add `C blocks B` (closing `B → A → C → B`).
2. Show the cycle is refused (`linkCycle`), including when the link is attempted through the inverse relation (*is blocked by*), and no row is inserted.
3. Delete/archive one of the tickets, restore it, and show the restored ticket does not resurrect a forbidden loop.

**Say:** "The graph stays acyclic under concurrent writes too — a cycle is refused even if it would only appear after restoring a deleted ticket."

## Scene 4: Activity, permissions and search (4:30–5:30)

**Screen:** Activity, restricted project session.

**Do**
1. Show `linked {key}` / `unlinked {key}` events in Activity on both sides of a link.
2. Restrict `WEB` and switch to `member@example.test`: show links into `WEB` are hidden and cannot be opened, while `DEMO ↔ DEMO` links still work.
3. Search for a linked ticket key and open it from `⌘K`; show the linked tickets panel reflects current live status/titles.

**Say:** "Links carry no privileged bypass: every target is checked against the viewer's access, and the activity trail records both sides of every change."

## Expected results

- All five relations (`blocks`, `is blocked by`, `duplicates`, `is duplicated by`, `relates to`) create canonical inverse rows and Activity events.
- Blocked badge and Done-transition blocking work; lead override is recorded; removing a link clears the badge.
- Cycles are refused, including via deleted/soft-restored tickets.
- Cross-project links honour project restrictions; self-links and duplicate links are rejected.

## Feature combinations exercised

Ticket links · inverse relations · blocked badge · enforced blocking & lead override · cycle detection · soft-delete/restore · cross-project permissions · activity events · search.

## Known errors / corrections (QA 2026-12-28)

None found on the first execution; see the QA log for the exact checks run.
