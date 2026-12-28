# 03 — Wiki page: draft to archive

**Duration:** ~6 minutes · **Type:** Knowledge life cycle · **Roles:** workspace owner, member

## The story

A team writes an onboarding guide together, resolves a publishing conflict, restores an older version after a bad edit, connects it to real tickets, reviews it for staleness, and finally archives it.

## Before you record

1. Start from the base seed (`pnpm seed`); workspace `demo`, space `DOCS`.
2. Give `member@example.test` **edit** access to `DOCS` (Space settings → Access).
3. Create two tickets in `DEMO`: `Set up laptop` and `Request VPN access`.
4. Have two browser contexts ready: `owner@example.test` and `member@example.test`.

## Scene 1: Space and page tree (0:00–1:00)

**Screen:** Wiki → `DOCS`.

**Do**
1. Show the space access levels and the nested page tree (Welcome + subpages).
2. Create a page `New hire onboarding` under Welcome.
3. Star the page and show it in the sidebar's STARRED section.

**Say:** "Spaces carry their own access rules, and pages nest in a tree. Starring puts the important guides one click away."

## Scene 2: Draft and conflict-aware publish (1:00–2:30)

**Screen:** Page editor in both sessions.

**Do**
1. In owner's session, type a heading and two paragraphs; show the autosaved **Draft** chip, then publish.
2. Both sessions open the editor from the same base version.
3. Owner edits paragraph 1 and publishes.
4. Member edits paragraph 2 (a non-overlapping block) and publishes — show the two edits merged.
5. Repeat with both editing the same block: show the conflict panel holding both versions and resolve it manually.

**Say:** "Drafts are private until publish. Publishing merges independent edits automatically, and when two people change the same block, you resolve the conflict instead of losing either version."

## Scene 3: Versions and restore (2:30–3:30)

**Screen:** Page history.

**Do**
1. Open **History** and show the numbered versions with authors and timestamps.
2. Make one more bad edit and publish.
3. Restore the earlier version — show it creates a new version rather than rewriting history.

**Say:** "Every publish is immutable. Restoring is itself a publish, so history tells the whole story."

## Scene 4: Connections and inline discussion (3:30–4:30)

**Screen:** Page view.

**Do**
1. Insert a ticket chip for `DEMO-2` and a link to `DEMO-3`; add a page link to Welcome.
2. Open an anchored inline comment, reply and resolve it; pin one summary thread.
3. Show **Backlinks** on Welcome and on the referenced tickets.

**Say:** "Pages and tickets point at each other with live status, and backlinks are derived from committed content, so nothing goes stale silently."

## Scene 5: Labels, verification and review (4:30–5:30)

**Screen:** Labels / Review.

**Do**
1. Add labels `onboarding` and `hr`, then browse pages by label.
2. Set a page owner and a review due date; show the page in the stale review queue.
3. Mark it verified and show it leave the stale list.

**Say:** "Owners, review dates and stale views keep documentation trustworthy without a separate audit tool."

## Scene 6: Archive and restore (5:30–6:00)

**Screen:** Space settings → Archived pages.

**Do**
1. Archive the page; show its children stay in place and its URL still opens.
2. Show it disappears from search and the tree.
3. Restore it from space settings.

**Say:** "Archiving hides a page from everyday navigation and search while keeping its history — and it's reversible."

## Expected results

- Non-overlapping concurrent publishes merge; same-block conflicts produce a conflict panel.
- Restore appends a new version; no version is mutated.
- Ticket chips show live status; backlinks appear on the linked targets.
- Archived page leaves search and the tree but remains reachable by URL and in space settings.

## Feature combinations exercised

Wiki spaces & ACLs · nested tree · drafts · three-way merge · version history & restore · ticket chips & backlinks · inline comments & pinning · labels · verification/review · archive.
