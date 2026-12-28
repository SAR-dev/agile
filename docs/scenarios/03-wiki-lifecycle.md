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
1. Show the seed space `DOCS` with only **Welcome** (no subpages yet), then open Space settings → **Access** to show the access levels.
2. Create a page `New hire onboarding` under Welcome (tree menu → **New child page**).
3. Star the page and show it in the **Starred** section on Wiki home (the shell sidebar's STARRED holds projects and spaces, not pages).

**Say:** "Spaces carry their own access rules, and pages nest in a tree. Starring puts the important guides one click away."

## Scene 2: Draft and conflict-aware publish (1:00–2:30)

**Screen:** Page editor in both sessions.

**Do**
1. In owner's session, type a heading and two paragraphs; the editor indicator shows **Saving… → Saved** (the **Draft** chip itself appears later on the published-page meta), then publish.
2. Both sessions open the editor from the same base version.
3. Owner edits paragraph 1 and publishes.
4. Member edits paragraph 2 (a non-overlapping block) and publishes — show the two edits merged.
5. Repeat with both editing the same block: publishing shows the **"This page was updated elsewhere"** banner. Click **View their version**, then Edit (your resumed draft is seeded with the merged content including conflict panels), fix the panel blocks, and Publish. Do **not** click **Overwrite** unless you mean to republish only your version.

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
1. Insert a ticket chip for the seeded `DEMO-2` ("Set up the demo workspace") and a link to `DEMO-3` ("Write the welcome page") — or search the Before-3 tickets by their real titles (they are `DEMO-4`+; bare `DEMO-2` substring-matches `DEMO-2x`). Add a page link to Welcome.
2. Select text → **Comment on selection**, reply, then close via More actions → **Close thread**. Pin a summary as the space admin (the member session has no pin item).
3. Show **Linked from** on Welcome and **Mentioned in** on the tickets.

**Say:** "Pages and tickets point at each other with live status, and backlinks are derived from committed content, so nothing goes stale silently."

## Scene 5: Labels, verification and review (4:30–5:30)

**Screen:** Labels / Review.

**Do**
1. Add labels `onboarding` and `hr`, then browse pages by label.
2. Set a page owner (there is **no UI to set a review due date** — see Known errors; verification defaults to +90 days, so the page enters the stale queue only after 90 unverified days or a DB backdate).
3. Mark it verified from the review queue to show it leave the stale list.

**Say:** "Owners, review dates and stale views keep documentation trustworthy without a separate audit tool."

## Scene 6: Archive and restore (5:30–6:00)

**Screen:** Space settings → Archived pages.

**Do**
1. Archive the page; show its children are **not** archived — they surface as top-level pages in the tree — and its URL still opens with an "archived" banner.
2. Show it disappears from the tree. (Search currently still finds archived pages — see Known errors.)
3. Restore it from space settings.

**Say:** "Archiving hides a page from everyday navigation and search while keeping its history — and it's reversible."

## Expected results

- Non-overlapping concurrent publishes merge; same-block conflicts produce a conflict panel.
- Restore appends a new version; no version is mutated.
- Ticket chips show live status; backlinks appear on the linked targets.
- Archived page leaves the tree but remains reachable by URL and in space settings; archived-page search exclusion is currently broken (see Known errors).

## Feature combinations exercised

Wiki spaces & ACLs · nested tree · drafts · three-way merge · version history & restore · ticket chips & backlinks · inline comments & pinning · labels · verification/review · archive.

## Known errors (QA 2026-12-28)

- **APP BUG — no UI to set a review due date.** `verifyPageAction` and the schema accept `reviewDueOn`, but the only UI caller passes nothing, so verification always defaults to +90 days and the stale queue cannot be reached through the UI on a fresh page (existing e2e backdates via DB fixtures). Scene 5 has been rewritten to say so instead of promising a date picker.
- **APP BUG — archived pages still appear in search.** `lib/search/service.ts` filters archived *spaces* and deleted pages, but not `pages.archivedAt`, so an archived page remains findable by full-text search even though it leaves the tree. (This contradicts the earlier assumption in this scenario; the tree exclusion and URL access work as described.)
- Script corrections also applied: starred pages appear on Wiki home (not the shell sidebar), the Draft chip is on the view-page meta while the editor shows Saving…/Saved, same-block conflicts resolve via "View their version" → Edit → fix panels → Publish (Overwrite republishes only your version), the headings are **Linked from** / **Mentioned in**, seed tickets `DEMO-2`/`DEMO-3` keep their seeded titles, and pinning a wiki summary thread is space-admin only.
