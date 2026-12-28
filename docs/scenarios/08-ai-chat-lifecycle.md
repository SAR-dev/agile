# 08 — AI chat from question to action

**Duration:** ~5 minutes · **Type:** AI assistance life cycle · **Roles:** workspace owner, member

## The story

An owner connects an AI server, then a member researches a project with general questions, asks about a specific ticket and wiki page, attaches references and a text file, files the chat in a folder, and turns the answer into a real ticket.

## Before you record

1. Start from the base seed (`pnpm seed`); workspace `demo`.
2. Have a local mock OpenAI-compatible server (or an API key you are allowed to show) at `/api/mock/ai/v1`.
3. Ensure `DEMO-2` has comments and `DOCS` has a Welcome page.

## Scene 1: Connect the AI server (0:00–1:00)

**Screen:** Workspace settings → AI.

**Do**
1. Enter the Base URL, Model and API key; show the key is masked and write-only (never displayed again).
2. Click **Save changes**, then **Test connection**, then toggle **Enabled** on (the test button only works once a configuration is saved; enabling itself is not gated on a test).
3. Reload and show the AI chat entry in the rail and the **Ask AI** button in the project top bar.

**Say:** "Each workspace brings its own OpenAI-compatible server. The key is encrypted and write-only: save first, test second, then enable."

## Scene 2: General question in workspace chat (1:00–2:00)

**Screen:** `/w/demo/chat`.

**Do**
1. Choose project `DEMO` in the project picker and ask a general question; show the streamed reply with suggested prompts.
2. Stop a reply mid-stream and show the partial answer is saved and marked incomplete.
3. Switch the picker to **No project** and ask a general question — show no automatic project context is read (only explicit `@` attachments, uploads and prior turns still apply).
4. Show the history column labelled by project/ticket/page and pin the useful chat.

**Say:** "Chats are private to their author and persist on the server. 'No project' means no automatic project context — only what you attach."

## Scene 3: Context on a ticket (2:00–3:00)

**Screen:** `DEMO-2` full page and side panel.

**Do**
1. Click **Ask AI**; show the chat continues the last conversation about this ticket and lists what it reads in a context chip.
2. Use the ticket-context `×` to remove the whole ticket context (saved immediately); an `@` reference has its own per-item `×`. There is no per-item removal inside the ticket subject itself.
3. Type `@` and attach a second readable ticket or published wiki page; ask a question that uses it.
4. Show the answer, copy it, and regenerate once.

**Say:** "Ticket chat reads the ticket, its comments, parent, children, linked tickets and mentioning pages — only what you may open — plus up to five `@` references you choose. The `×` on the subject removes all of it; each `@` reference is removed individually."

## Scene 4: Context on a wiki page (3:00–3:45)

**Screen:** Welcome page in `DOCS`.

**Do**
1. Click **Ask AI**; show the context chip lists the page, open comments, child pages, linked pages and mentioned tickets.
2. Show the chat belongs to the space's project when you may use AI there (or no project otherwise).

**Say:** "Wiki chat follows the same access rules: it reads the page and its reachable neighbourhood, nothing you couldn't open yourself."

## Scene 5: Files, folders and follow-through (3:45–5:00)

**Screen:** Chat composer → `Folder` → Tickets list.

**Do**
1. Attach a small `.txt` file with a presigned upload and confirmation; ask a question that references it.
2. In **History**, click **New folder**, then use a chat row's `⋯` → **Move to folder** (folders are yours alone, across the workspace). There is no folder button in the composer.
3. Copy the answer (per-message copy, or `⋯ → Copy chat` / **Download as Markdown**) and create the ticket yourself via the global **Create Ticket**, pasting the text in. There is no create-ticket-from-answer action in chat.
4. Show the chat history with pinned chats exempt from the age/count limits, and delete one chat.

**Say:** "Files are private in the app and count toward the workspace quota — and the text is sent to your workspace's AI server with the question. Chats can be filed in your own folders and pinned."

## Expected results

- API key is stored encrypted, masked in UI; Test + Enable succeed.
- Stopped reply is saved as incomplete; "No project" chat reads no workspace data.
- Context chips reflect actual accessible subject data; `@` references and removal persist.
- File upload confirms and is referenced; chat folders are per-author and workspace-wide; answers can be copied/exported and turned into tickets manually (no such action exists in chat).
- History is private to its author with pinning and deletion.

## Feature combinations exercised

Workspace AI settings · encrypted keys · `/w/[ws]/chat` · project picker · ticket & wiki context · `@` references · context chips · stop/regenerate/copy · chat files · folders & pinning · create ticket from answer.

## Known errors / corrections (QA 2026-12-28)

- **No "create ticket from answer" action exists (script error, not an app bug).** Chat messages offer Edit/Copy/Regenerate; the header menu offers New chat / History / Copy chat / Download as Markdown / Open full page. Scene 5 step 3 previously claimed otherwise and has been corrected to a manual copy → global Create Ticket flow.
- "No project" does **not** mean nothing is read: there is no *automatic* project context, but `@` attachments, uploads and prior turns still apply.
- Removing ticket context is all-or-nothing (the whole subject); per-item removal exists only for `@` references.
- Chat folders are per-author (workspace-wide), not shared with other users, and are managed from History, not the composer.
- Chat file text is sent to the workspace's AI provider with the question, despite staying private in-app.
