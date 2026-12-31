# 11 — AI and workspace chat

Agile brings **your own OpenAI-compatible provider**: each workspace configures one base URL, model and API key, encrypted with `AI_ENC_KEY` and write-only in the UI. No provider key ships with the app. AI drafts are previews inserted manually by the user — nothing is saved automatically. Workspace chat answers over project/ticket/wiki context, `@` references, uploaded files and the app's own documentation, and is **private to its author**.

![Workspace AI chat beside its private history](../screenshots/19-workspace-chat.png)

## Provider configuration

```mermaid
flowchart LR
    Owner["Workspace owner<br/>(workspace:manage)"] --> Settings["/w/[ws]/settings/ai<br/>app/actions/ai.ts"]
    Settings --> Rate["rateLimitGuard('ai:save', 30/h)"]
    Rate --> Enc["encryptAiKey()<br/>AES-256-GCM with AI_ENC_KEY"]
    Enc --> DB[("workspace_ai_settings<br/>base_url · model · api_key_enc<br/>enabled · supports_images · allow_pdf_uploads")]
    DB --> Read["getSettings(): public view<br/>hasApiKey boolean only"]
    DB --> Internal["getInternalSettings(): decrypts<br/>only when executing a request"]
    Internal --> Client["lib/ai/client.ts<br/>validateAiBaseUrl() + DNS-pinned IP<br/>response cap 1 MB / 20k chars"]
```

`lib/ai/url-policy.ts` classifies addresses and rejects unsafe destinations; non-streaming calls pin the DNS-validated IP to prevent rebinding, and errors are mapped to localized `errors.ai.*` keys without logging request bodies or keys. Rate limits: 20 requests/5 min per user, 100/hour per workspace, 10/10 min for connection tests.

## Drafting and summaries

`assistTicketDescriptionAction` checks `ai:use`, loads the ticket and requires `ticket:edit`; `assistPageSummaryAction` requires `page.canEdit`. `lib/ai/service.ts` calls `chatCompletion` with prompts from `lib/ai/tasks.ts` (`DRAFT_MAX_TOKENS` 700 en / 1200 ja). Prompts include ticket key, type, status, title, current description and instruction, forbid inventing links/names/dates/acceptance criteria, and follow the viewer's locale (Japanese polite です・ます調). The result is returned for **manual insertion**.

## Chat request lifecycle

Chat lives at `/w/[ws]/chat` (full-screen conversation beside history) and as a slide-over panel on project pages. A chat may belong to a project, no project, a ticket or a published wiki page.

```mermaid
sequenceDiagram
    autonumber
    actor U as Author
    participant R as POST /api/projects/chat
    participant H as lib/ai/chat-history.ts
    participant X as lib/ai/* context builders
    participant P as Provider (streamText)
    participant DB as PostgreSQL

    U->>R: newest question only (≤4000 chars) + chatId + references + fileIds
    R->>R: originGuard · getCtx · assertCan("ai:use")<br/>project access check (404 if restricted)<br/>rateLimitGuard(user + workspace)
    R->>H: saveQuestion() tx
    H->>DB: create chat on first question (ON CONFLICT DO NOTHING)<br/>SELECT chat FOR UPDATE · dedupe clientMessageId<br/>attach ready files · prune > 50 unpinned chats
    H-->>R: last 10 messages · replySeq · questionIds
    R->>X: resolve references (@, KEY-N, /wiki/SPACE/uuid)<br/>re-check access on each · loadReferenceContext
    R->>X: loadFileContext + loadChatImages
    R->>X: selectAppDocs(questions, locale)
    opt chat has a subject (ticket or page)
        R->>X: buildSubjectContext(remaining budget)
    end
    opt no subject
        R->>X: buildProjectContext(remaining budget)
    end
    R->>P: streamText(system prompt + fenced data on last user message)
    P-->>U: UI message stream (text deltas, : ping every 15 s,<br/>metadata: omitted, references, shortened, contextShortened...)
    R->>H: finally: saveReply() even on abort/error<br/>(empty replies ignored)
    H->>DB: ai_chat_messages (seq: odd=user, even=assistant)
```

Only the newest question is trusted from the client: earlier turns are loaded from the database, so a caller cannot forge `system` messages. Retry dedupes by `client_message_id` (same text keeps the old reply until overwritten; edited text rewrites the question and deletes later messages).

## Context assembly and the 16,000-character budget

Every piece of context is **checked against the reader's current access** on every question, then fitted into a bounded budget with explicit omission markers.

```text
CONTEXT_CAP = 16,000 characters
┌──────────────────────────────────────────────────────────────────┐
│ <app_docs>  ≤ 4,000  (user guide + behavior reference sections)  │
├──────────────────────────────────────────────────────────────────┤
│ @ references ≤ 10,000 total (≤ 6,000 per reference, ≤ 5 chosen)  │
├──────────────────────────────────────────────────────────────────┤
│ Subject context (ticket or page) OR project context              │
│   (gets whatever remains; whole lines fitted in priority order)  │
└──────────────────────────────────────────────────────────────────┘
```

| Builder | What it gathers | Limits |
| --- | --- | --- |
| `buildSubjectContext` → `buildTicketContext` (`ticket-context.ts`) | Description, pinned + newest open comments, parent/children/linked tickets (1 hop), readable backlink/linked wiki pages | Description ≤ 6000, ≤ 30 comments (≤ 600 chars), ≤ 30 related tickets, ≤ 10 wiki pages (≤ 1200) |
| `buildSubjectContext` → `buildPageContext` (`page-context.ts`) | Published page body, open comments, child/linked pages, mentioned tickets | Body ≤ 10000, ≤ 30 comments, ≤ 10 children + ≤ 10 linked pages, ≤ 30 mentioned tickets |
| `buildProjectContext` (`project-context.ts`) | Active sprint, open tickets, done-in-sprint tickets, 5 recent accessible wiki pages, up to 3 mentioned tickets with comments | ≤ 200 open + ≤ 200 done; budgets whole lines in priority order; reports `omitted` count so per-assignee figures stay honest |
| `loadReferenceContext` (`chat-references.ts`) | `@` references plus `KEY-N` and `/wiki/SPACE/<uuid>` links detected in the question | `REFERENCES_CAP = 10,000`, `REFERENCE_CAP = 6,000`, fair sharing (shortest body first) |
| `selectAppDocs` (`app-docs.ts`) | Sections of `docs/user-guide.md` (or `docs/ja/user-guide.md`) and `docs/behavior-reference.md`, matched by weighted keywords with Japanese term expansion | `APP_DOCS_CAP = 4,000`, ≤ 4 sections; each carries an absolute link built from `APP_URL` |

Data is placed in `<project_data>` and `<app_docs>` fences **on the last user message**, with `<` tag names escaped inside blocks so retrieved text cannot break fences or forge instructions. The system prompt states the asker's workspace and project role, restricts project facts to `<project_data>`, restricts app guidance to `<app_docs>` (with exact link, otherwise "docs don't cover it"), and forbids inventing keys, names or dates.

## Chat files, images and app help

- **Chat files** (`ai_chat_files`) are private and quota-counted under `pg_advisory_xact_lock(hashtext(workspaceId))`: request a 600 s presigned PUT → confirm (size, optional ClamAV fail-closed scan, strict UTF-8 text extraction or `extractPdfText`, or re-encode image to a fresh key). Text files are always allowed; PDF (≤ 10 MB, 50 pages) and images (≤ 5 MB, longest side 1568) require a workspace owner to enable each switch. Limits: 3 files/question, 10/chat, 20,000 characters of extracted text, ≤ 3 images per request. Images are sent to the model as bytes, never storage URLs.
- **Referenced attachments:** up to 10 ready attachments of referenced tickets/pages are listed as downloadable metadata at stream start (`referenceFiles`).
- **App help:** every chat (project, no project, ticket and page) can answer "how do I…" or "why was this refused" using `lib/ai/app-docs.ts`; `next.config.ts` traces the three documentation files into the standalone build.

## Privacy and retention

| Rule | Enforcement |
| --- | --- |
| Questions and replies private to author | `ai_chats.user_id`; `subjectVisible` SQL hides chats whose subject is deleted or no longer readable |
| 50 unpinned chats per user per workspace/project | `chat-history.ts` prunes by `updatedAt` on new questions; up to 10 pinned chats are exempt from age and count limits |
| 90-day retention after last message | `cleanup.expired` deletes `ai_chats` with `updated_at < now() - 90 days AND pinned_at IS NULL`; rename / pin / move deliberately do **not** touch `updatedAt` |
| Membership ends | Membership cleanup revokes access to the workspace and its chats |
| Stale chat files | `sweepChatFiles` deletes `ai_chat_files` with `message_id IS NULL` older than 24 h (1 h if not `ready`), S3 object first |
| Mock AI provider | `/api/mock/ai/v1/chat/completions` gives deterministic streamed responses for demos and screenshots |

## Next

[12 — Integrations, webhooks and automations](12-integrations-and-automations.md) covers external events and rule execution.
