# Plan: refer to tickets and wiki pages in project chat

Status: implemented.

## Problem

- A ticket is only understood if its key is typed, and only for the latest question, so follow-ups lose the details.
- Only tickets of the current project can be named.
- A wiki page cannot be chosen. The AI sees at most 5 recent titles with a short excerpt.

## Goal

A member types `@`, picks a ticket or wiki page, and asks about it. The AI reads its content, and follow-up questions still work.

**Out of scope:** attachments and images, AI editing tickets or pages, searching the whole wiki automatically, tickets from other projects.

## How it works for the user

1. Type `@` in the message box, or press an **Add reference** button.
2. A list shows matching tickets and pages. Arrow keys and Enter choose one.
3. The choice appears as a removable chip above the box.
4. Chips stay attached to the chat until removed.
5. Each answer lists the references it used, as links.

Chips are used instead of special text inside the message, so titles with spaces and Japanese input stay simple. `@` must not open the list while an IME conversion is in progress.

Typing a ticket key, or pasting a ticket or wiki page link, also adds the chip.

## Agreed decisions

| Question | Decision |
|---|---|
| Which tickets? | Current project only |
| Which wiki pages? | Any published page in the workspace that the user can read |
| Drafts and archived pages? | Excluded |
| How many references per chat? | 5 |
| Do they carry over to follow-ups? | Yes, until removed |

## Server

**Storage.** One new table, `ai_chat_references`: `chat_id` (cascade delete), `kind` (`ticket` or `page`), `target_id`, `created_at`, unique per chat and target. Only IDs are stored, never a copy of the content. The names of the references used are read fresh when shown.

**Request.** The chat route also accepts `references: [{ kind, id }]`. It saves them with the question.

**Access check.** Permissions are checked **on every question**, not only when the reference is picked. A deleted or restricted item is skipped, and the user sees "1 reference is no longer available" without its title.

**Loading content.** Reuse the existing functions: `getByKey` and `listForTicket` for tickets, the wiki read model for pages (`content_text`), and `searchPagesForLink` or `globalSearch` for the picker.

**Context budget.** The limit is 16,000 characters today.

| Part | Limit |
|---|---|
| All references together | 10,000 |
| One ticket or page | 6,000 |
| Rest of the project data | what remains, at least 6,000 |

Space is split fairly between references. A shortened page is marked as such, both for the AI and on screen.

## Steps

1. **Server:** table, migration, content loading, access checks, budget, tests.
2. **Picker:** search action, `@` list, chips, English and Japanese text.
3. **Answers:** show the references used and the warnings.
4. **Docs:** features, user guide, architecture, decisions, and the `AGENTS.md` mock API note.

Each step can be its own patch. Step 1 has no visible change.

## Tests

- A user cannot search for or load a page or ticket they cannot read.
- Access removed mid-chat stops the content from being sent.
- Follow-up questions still include the references.
- Long pages are cut to the budget; 5 large references still fit.
- Browser test: keyboard selection, Japanese IME input, remove a chip.

## Risks

- **Old answers keep old content.** Removing access stops new loading, but earlier replies in the chat may still quote the page. They are also sent back to the AI as history.
- **More data leaves the server.** Full page text goes to the configured AI provider.
- **Instructions hidden in pages.** The prompt already says to treat content as data, but that is not a guarantee. The AI cannot change anything, which limits the harm.
- **Long pages.** Only the start of a very long page is read. Picking the most relevant sections would be a later improvement.
