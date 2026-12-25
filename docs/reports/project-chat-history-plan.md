# Plan: saved chat history for project AI chat

Status: final, defaults approved. Not yet implemented.
Builds on `ask-ai-cat-full.patch` (branch `develop`).

## Goal

A member can start a new chat in a project, see their past chats, reopen one and continue it, and delete it, on any device. This works in both the top bar panel and the full `/chat` page.

**Out of scope:** sharing chats, search, renaming, export, admin viewing, chat across projects.

## Decision this changes

`docs/decisions.md` says no prompt or completion is stored, and the original chat plan listed saved history as out of scope. This feature stores both for project chat, so `decisions.md` has to say so. Other AI drafting features stay unchanged.

## Agreed decisions

| Question | Decision | Why |
|---|---|---|
| Who can see a chat? | Only the person who wrote it | Simplest and safest |
| How long is it kept? | 90 days after the last message | Same period as notifications |
| How many chats? | 50 per user per project; the oldest is removed | Stops unlimited growth |
| Member removed from the workspace? | Delete their chats | Answers can contain project data |
| Existing browser history? | Do not import it; remove it | Imported "AI replies" could not be verified |

## Database

New file `db/schema/ai-chat.ts`, with a generated migration.

`ai_chats`

| Column | Notes |
|---|---|
| `id` | uuid, primary key |
| `workspace_id`, `project_id` | composite foreign key to `projects (id, workspace_id)`, cascade delete |
| `user_id` | foreign key to `users`, cascade delete |
| `title` | first question, cut to 80 characters |
| `created_at`, `updated_at` | `updated_at` changes on each message |

Index: `(user_id, project_id, updated_at desc)`.

`ai_chat_messages`

| Column | Notes |
|---|---|
| `id` | uuid, primary key |
| `chat_id` | foreign key to `ai_chats`, cascade delete |
| `seq` | order within the chat, unique with `chat_id` |
| `role` | `user` or `assistant` |
| `content` | text |
| `finish_reason` | null, `stop`, `length`, `aborted`, `error` |
| `created_at` | timestamp |

## Server

**Service** `lib/ai/chat-history.ts`: create, list, get, append, delete. Every call filters by user, workspace and project, and checks `ai:use` and current project access. Another person's chat returns "not found".

**Actions** in `app/actions/project-chat.ts`: `listChats`, `getChat`, `deleteChat`.

**Streaming route** `app/api/projects/chat/route.ts`:

1. The request becomes `{ workspaceId, projectId, locale, chatId, message }`. The browser creates the `chatId`.
2. The server loads the last 10 messages from the database. The browser no longer sends history, so it cannot fake earlier AI replies.
3. Save the question before calling the AI provider, creating the chat if needed.
4. Save the reply when the stream ends. If the user presses Stop, closes the tab or the provider fails, save the partial reply with its reason.
5. Retry reuses the saved question instead of adding it twice.

Existing rate limits stay.

**Cleanup:** add the 90-day delete to `lib/jobs/cleanup-sql.mjs`, which both the app and the worker use. Delete a member's chats in the same transaction that removes their membership.

## Interface

- The panel header gets **New chat** and **History** icon buttons with tooltips.
- History shows title and date, newest first, with delete and a confirmation.
- Opening the panel loads the most recent chat.
- The full page uses the same component. The current chat carries over through **Open full page**.
- **Clear** is replaced by **Delete chat**.
- Loading, empty and error states, with English and Japanese text.

`project-chat-provider.tsx` drops `localStorage` and tracks the current `chatId`.

## Steps

1. Schema and migration.
2. History service, with permission tests.
3. Streaming route saves and loads messages.
4. Provider and interface.
5. Retention and member removal.
6. Docs: `decisions.md`, `architecture.md`, `features.md`, user guide (English and Japanese), `runbook.md` for retention and backups.

## Tests

- A user cannot list, read, continue or delete another user's chat.
- Losing project access or disabling AI blocks history.
- Stopped and failed replies are saved once; retry creates no duplicate.
- The 50-chat limit, 90-day cleanup and member removal delete the right rows.
- Browser test: ask, start a new chat, reopen the old one, reload, delete.

The read-only mock API gets no chat endpoints, because chats are private per user. Add that to the "intentionally uncovered" list in `AGENTS.md`.

## Risks

- **Sensitive data at rest.** Chats are stored as plain text and included in database backups.
- **Stale content.** A saved answer can repeat data from a ticket or wiki page that was later deleted or restricted. It stays until the chat is deleted or expires.
- **Saving during disconnects.** This is the trickiest part and needs a real test against the streaming route.
