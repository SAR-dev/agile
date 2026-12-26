# Plan: organize and polish project AI chat

Status: phases 1 to 4 implemented.
Builds on [project-chat-history-plan.md](project-chat-history-plan.md), on branch `develop`.

## Goal

Make saved chats easier to organize, find and use. Twelve small improvements in four phases. Each phase can ship as its own patch.

| Phase | Contents | Migration |
|---|---|---|
| 1. Quick wins | Search, date groups, drafts, copy and download | No |
| 2. Rename and pin | Rename, pin, row menu, title in header | Yes |
| 3. Folders and emoji | Folders with emoji, emoji per chat | Yes |
| 4. Conversation | Better formatting, edit last question | No |

**Out of scope:** sharing chats, searching message text, AI-generated titles, drag and drop, nested folders, admin viewing.

The history plan listed search, renaming and export as out of scope. This plan brings in title search, renaming and export.

## Rules for all phases

| Topic | Rule |
|---|---|
| Ownership | Every read and write filters by user, workspace and project, as `ownedBy()` does now. Another person's chat or folder is "not found". |
| Access | Actions go through `chatScope()`, which checks project access and the `chatData` rate limit. |
| AI switched off | Organizing (rename, pin, move, delete) needs `ai:use` only, like delete today. Listing and reading stay as they are. |
| `updated_at` | Only a new message changes it. Rename, pin, move and emoji must not, or they would reorder the list and restart the 90 days. |
| Text | Every string goes in both `messages/en.json` and `messages/ja.json`. |
| Japanese input | Enter during IME conversion must not submit (`isComposing` or `keyCode === 229`), in every new text field. |
| Layout | Works in the 30rem panel, on the full page and on mobile. |

## Phase 1: quick wins (no database change)

### 1.1 Search by title
- A search field at the top of History. Filters the loaded list in the browser.
- Case-insensitive. Normalize both sides with `normalize("NFKC")` so full-width and half-width Japanese match.
- Empty result shows "No chats match".

### 1.2 Date groups
- Headings: Today, Yesterday, Last 7 days, Older. Based on `updatedAt` in the browser's time zone.
- Put the grouping in a pure function, `lib/ai/group-chats.ts`, so it can be tested with a fixed "now".
- Empty groups are hidden.

### 1.3 Keep drafts
- Today the draft is lost when History opens or the panel closes, because `Conversation` unmounts.
- Keep a `Map<chatId, string>` in a ref in `ProjectChatProvider`. Read it when `Conversation` mounts, write on change, clear on send and on delete.
- A new, unsent chat keeps its draft while the provider is alive. Drafts are not stored in the browser or on the server, so a reload clears them.

### 1.4 Copy or download the chat
- "Copy chat" and "Download .md" for the open chat.
- Build the Markdown in the browser from the loaded messages: title, then each turn under **You** or **Assistant**, with reference labels.
- Pure function in `lib/ai/chat-export.ts`. File name from the title, with `/ \ : * ? " < > |` removed.
- Disabled while a reply is streaming.

**Files:** `project-chat-history.tsx`, `project-chat.tsx`, `project-chat-provider.tsx`, `project-chat-actions.tsx`, two new files in `lib/ai/`.

**Done when:** search and groups work together, a draft survives a trip to History, and a downloaded file opens as readable Markdown.

## Phase 2: rename and pin

### Database
Add to `ai_chats`:

| Column | Type | Notes |
|---|---|---|
| `pinned_at` | timestamptz, null | Null means not pinned |

Generate with `pnpm drizzle-kit generate` and read the SQL.

### Pin rules
- At most **10** pinned chats per user per project.
- Pinned chats are not removed by the 50-chat cap or the 90-day cleanup.
- Removing a member or deleting a project still deletes them.

### Server
`lib/ai/chat-history.ts`:
- `renameChat(scope, chatId, title)`: trim, collapse spaces, reject empty, cut to 80 characters as `saveQuestion` does.
- `setPinned(scope, chatId, pinned)`: in one transaction, take `pg_advisory_xact_lock` on user and project, count pins, then update. Over the limit is a `ValidationError`.
- `listChats`: return all pinned chats (newest pin first), then the 50 newest unpinned. Include `pinnedAt`.
- `saveQuestion`: the pruning query counts only unpinned chats.

`lib/jobs/cleanup-sql.mjs`: add `AND pinned_at IS NULL` to the `aiChats` statement.

`app/actions/project-chat.ts`: `renameChatAction`, `pinChatAction`.

### Interface
- **Row menu:** replace the trash button with a `⋯` menu (`DropdownMenu`): Rename, Pin or Unpin, Delete. Delete keeps its confirmation.
- **Rename:** inline field in the row. Enter saves, Escape cancels. In the panel, Escape must not also close the sheet.
- **Pinned group:** above the date groups.
- **Header title:** show the current chat's title; click to rename. Hidden for a chat that is not saved yet. The provider holds the title and updates it after a rename.
- **Unpinning an old chat:** if its last message is over 90 days old, confirm first: it will be removed at the next cleanup.

**Done when:** a pinned chat survives both the cap and the cleanup, and renaming leaves the order unchanged.

## Phase 3: folders and emoji

### Database
New table `ai_chat_folders`:

| Column | Notes |
|---|---|
| `id` | uuid, primary key |
| `workspace_id`, `project_id` | composite foreign key to `projects (id, workspace_id)`, cascade |
| `user_id` | foreign key to `users`, cascade |
| `name` | text, 1 to 40 characters |
| `emoji` | text, null |
| `created_at` | timestamptz |

Index: `(user_id, project_id)`.

Add to `ai_chats`: `folder_id` (null, foreign key to `ai_chat_folders`, **on delete set null**) with an index, and `emoji` (null).

### Rules
- At most **20** folders per user per project.
- Folders are private and sorted by name.
- Deleting a folder keeps its chats; they become unfiled.
- Chats in folders still count toward the 50 and still expire after 90 days. Otherwise filing would bypass both limits.
- A pinned chat shows only under Pinned, and returns to its folder when unpinned.
- Emoji must come from `REACTION_EMOJI_PALETTE` in `lib/projects/reaction-emojis.ts`. No emoji library.

### Server
- New `lib/ai/chat-folders.ts`: list, create, update, delete.
- `moveChat(scope, chatId, folderId | null)`: check that **both** the chat and the folder belong to the caller in this project. The foreign key alone does not.
- `setChatEmoji(scope, chatId, emoji | null)`.
- `lib/workspaces/service.ts`: where a member's chats are deleted (leave and remove), delete their folders too.
- Matching actions, with zod validation.

### Interface
- History order: Pinned, folders, then date groups for unfiled chats.
- Folders collapse. Remember the open state per viewer in `localStorage`, wrapped in `try/catch`, under a key that does not start with `project-chat:` (the provider deletes those).
- "New folder" button in the History header. Folder menu: Rename, Change emoji, Delete.
- Chat row menu gains "Move to folder" and "Set emoji".
- Search shows matches from all folders, opened.

**Done when:** a chat can be filed, moved out and survive its folder's deletion, and another user's folder id is refused.

## Phase 4: conversation

### 4.1 Better answer formatting
In `project-chat-text.tsx`, keeping the current rule of no raw HTML:
- **Tables:** a header row, a `---` separator row, then body rows. Scroll sideways in the panel.
- **Links:** `[text](url)` for `http` and `https` only, opened with `rel="noopener noreferrer"`, with the URL as the tooltip. Anything else stays plain text.
- **Italics:** `*text*` only, so `snake_case` is left alone.
- Half-written syntax during streaming shows as plain text.

### 4.2 Edit the last question
- An edit button on the latest question only, when nothing is streaming.
- The browser calls `sendMessage({ text, messageId })`, which replaces that turn and keeps the message id. Confirm this against the installed AI SDK version first.
- **Server change needed:** `saveQuestion` treats the same id as a retry and ignores the new text. When the text differs, it must update the question and delete the old reply in the same transaction.
- References are detected again from the new text. Attached chips stay.
- If the reply fails, the edited question stays with Retry. The old answer is gone, so the edit field says it will be replaced.
- The title does not change.

**Done when:** after a reload, only the edited question and its new answer remain, and a plain retry behaves as before.

## Tests

| Phase | Tests |
|---|---|
| 1 | Grouping around midnight and across time zones; NFKC search; draft kept across views; export output and file name |
| 2 | `tests/ai/chat-history.test.ts`: ownership, pin limit, cap and cleanup skip pinned, `updated_at` unchanged; row menu and IME Enter |
| 3 | Folder ownership, cross-project move refused, set null on delete, member removal |
| 4 | `project-chat-text.test.tsx`: tables, unsafe link schemes; edit versus retry in history and route tests |

Also run the i18n tests in `tests/i18n/`, and extend `e2e/project-chat.spec.ts` for rename, pin and folders.

## Docs to update

- `docs/decisions.md` (phase 2): pinned chats are exempt from the 50-chat cap and the 90-day removal, up to 10.
- `docs/architecture.md` (phases 2 and 3): new columns and table.

## Decisions to confirm

| Question | Proposed |
|---|---|
| Are pinned chats kept indefinitely? | Yes, up to 10 |
| Do folders protect chats from removal? | No |
| Folder limit | 20 |
