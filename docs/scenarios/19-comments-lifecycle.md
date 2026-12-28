# 19 — Comments on tickets and wiki pages

**Duration:** ~6 minutes · **Type:** Discussion life cycle · **Roles:** workspace owner, member, viewer

## The story

A teammate opens a rich-text discussion on a ticket, mentions a colleague, replies in a thread, reacts, pins the diagnosis as the summary, closes and reopens the thread, and then does the same on a wiki page with an inline selection comment — while a read-only viewer is kept out of the conversation.

## Before you record

1. Start from the base seed (`pnpm seed`); workspace `demo`, project `DEMO`, space `DOCS`.
2. Have `owner@example.test`, `member@example.test` and `viewer@example.test` sessions ready.
3. Ensure `DEMO-2` ("Set up the demo workspace") and the `DOCS` Welcome page exist, and the worker is running for mention emails.

## Scene 1: Rich comment and mention on a ticket (0:00–1:30)

**Screen:** `DEMO-2` → Comments.

**Do**
1. In the composer, write a comment with **bold**, *italic*, inline `code`, a bulleted list, a blockquote and a safe `https://` link; include `@member@example.test` via the mention picker so it becomes a mention node, plus a `#DEMO-3` ticket chip.
2. Submit with **Cmd/Ctrl+Enter**; show the rendered formatting, the live ticket chip with status, and `Comment added` toast.
3. Switch to `member@example.test`: show the mention in the bell and inbox, with a link straight to the comment.

**Say:** "Comments are real rich-text documents with the same safe formatting subset as the rest of the app. Mentions and ticket chips carry live state and trigger notifications through the worker."

## Scene 2: Thread actions (1:30–3:15)

**Screen:** Ticket comments.

**Do**
1. **Reply** one level to the comment with a short diagnosis; add an emoji reaction to the parent comment and show the count.
2. **Edit** the reply; show the `(edited)` marker and the `activityEdited` event in Activity.
3. From **More actions**, choose **Pin as summary** and show the `Pinned` label at the top.
4. Choose **Close thread**, then show it under the closed threads summary; **Reopen thread** brings it back with `activityCommentReopened`.
5. Delete a separate scratch comment: show the `(deleted)` tombstone while its replies remain.

**Say:** "Threads keep their shape: reactions, edits, a pinned summary, close/reopen, and deletion that leaves replies intact instead of erasing the conversation."

## Scene 3: Inline comment on a wiki page (3:15–4:45)

**Screen:** `DOCS` Welcome page.

**Do**
1. Select a phrase in the published page and choose **Comment on selection**; write a comment with a mention `@member@example.test` and submit.
2. Show the anchored highlight and the comment in the page's discussion.
3. Reply and close the thread via More actions → **Close thread**; as the space admin, pin a summary comment (the member session has no pin item).

**Say:** "Wiki comments attach to the exact words being discussed, while the same mention, reply, pin and close controls keep discussions consistent across tickets and pages."

## Scene 4: Read-only viewer (4:45–5:30)

**Screen:** `viewer@example.test` session on `DEMO-2` and Welcome.

**Do**
1. Restrict `DEMO` and list `Demo Viewer` as **Viewer** on that project; show no comment composer or Reply button on the ticket (a workspace member on an open project still has `ticket:comment` — the name "Viewer" is not a role).
2. Show the viewer can read existing comments and reactions but cannot edit, delete, pin or close threads.

**Say:** "Reading a conversation does not grant write access — comment actions follow the same project and space permissions as the underlying content."

## Expected results

- Rich formatting, safe links, `@` mentions and `#` ticket chips render and persist on ticket and wiki comments.
- Mentions notify the target user in-app (and by email via the worker).
- Reply, edit, reaction, pin, close, reopen and delete-before-replies all work with matching Activity events.
- Viewers are read-only; wiki selection comments are anchored to the selected text.

## Feature combinations exercised

Ticket comments · wiki inline comments · rich-text subset · mentions & notifications · ticket chips · reactions · threaded replies · pinning · close/reopen · soft deletion · permission gating.

## Known errors / corrections (QA 2026-12-28)

None found on the first execution; see the QA log for the exact checks run.
