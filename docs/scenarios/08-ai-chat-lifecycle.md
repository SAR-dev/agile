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
2. Click **Test**, then enable the server.
3. Show the AI chat entry in the rail and the **Ask AI** button in the project top bar.

**Say:** "Each workspace brings its own OpenAI-compatible server. The key is encrypted and write-only, and nothing is enabled until the connection is tested."

## Scene 2: General question in workspace chat (1:00–2:00)

**Screen:** `/w/demo/chat`.

**Do**
1. Choose project `DEMO` in the project picker and ask a general question; show the streamed reply with suggested prompts.
2. Stop a reply mid-stream and show the partial answer is saved and marked incomplete.
3. Switch the picker to **No project** and ask a general question — show no project data is read.
4. Show the history column labelled by project/ticket/page and pin the useful chat.

**Say:** "Chats are private to their author and persist on the server. Choosing 'No project' answers without reading workspace data."

## Scene 3: Context on a ticket (2:00–3:00)

**Screen:** `DEMO-2` full page and side panel.

**Do**
1. Click **Ask AI**; show the chat continues the last conversation about this ticket and lists what it reads in a context chip.
2. Remove one context item from the chip and show the removal is saved immediately.
3. Type `@` and attach a second readable ticket or published wiki page; ask a question that uses it.
4. Show the answer, copy it, and regenerate once.

**Say:** "Ticket chat reads the ticket, its comments, parent, children, linked tickets and mentioning pages — only what you may open — plus up to five `@` references you choose."

## Scene 4: Context on a wiki page (3:00–3:45)

**Screen:** Welcome page in `DOCS`.

**Do**
1. Click **Ask AI**; show the context chip lists the page, open comments, child pages and linked pages.
2. Show the chat belongs to the space's project when you may use AI there (or no project otherwise).

**Say:** "Wiki chat follows the same access rules: it reads the page and its reachable neighbourhood, nothing you couldn't open yourself."

## Scene 5: Files, folders and follow-through (3:45–5:00)

**Screen:** Chat composer → `Folder` → Tickets list.

**Do**
1. Attach a small `.txt` file with a presigned upload and confirmation; ask a question that references it.
2. File the chat in a folder shared across the workspace; show the folder view.
3. Export/copy the answer, then use **Create Ticket** to turn the suggestion into a `DEMO-*` ticket.
4. Show the chat history with pinned chats exempt from the age/count limits, and delete one chat.

**Say:** "Files stay private and count toward the workspace quota. Chats can be organised, pinned, and turned into tracked work when the conversation reaches a decision."

## Expected results

- API key is stored encrypted, masked in UI; Test + Enable succeed.
- Stopped reply is saved as incomplete; "No project" chat reads no workspace data.
- Context chips reflect actual accessible subject data; `@` references and removal persist.
- File upload confirms and is referenced; chat folders work; answers can be copied or turned into tickets.
- History is private to its author with pinning and deletion.

## Feature combinations exercised

Workspace AI settings · encrypted keys · `/w/[ws]/chat` · project picker · ticket & wiki context · `@` references · context chips · stop/regenerate/copy · chat files · folders & pinning · create ticket from answer.
