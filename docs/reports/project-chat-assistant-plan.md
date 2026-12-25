# Project-Scoped AI Chat Assistant — Implementation Plan

## 1. Goal

Add an interactive, project-scoped AI chat assistant to the board page. Users can ask
natural-language questions about a project and get answers grounded in the project's
tickets, sprint and metadata, using the workspace's configured OpenAI-compatible
provider.

## 2. Scope & non-goals

### In scope
- Slide-over chat panel on `/w/[ws]/p/[key]/board`.
- Multi-turn conversation held in client state (ephemeral).
- Context bundle built server-side from project data.
- Permission gating (`ai:use` + project access).
- Rate limiting per user/workspace.

### Out of scope (v1)
- Streaming responses (non-streaming only).
- Persisted conversation history / DB tables.
- RAG / embeddings / vector search.
- Wiki page body ingestion (only titles/links in v1; see §6).
- Ticket comment ingestion.
- Cross-project or workspace-wide chat.

## 3. User flows

1. User opens a project board.
2. Clicks "Ask AI" button in the board header (next to SprintActions).
3. Slide-over panel opens on the right with suggested prompts.
4. User types a question (or clicks a suggestion) → loading indicator → assistant reply.
5. Conversation continues; "Clear" resets; "Copy" copies an answer.
6. Panel closes; conversation is lost (ephemeral).

### Suggested prompts
- "Summarize open bugs and blockers."
- "What's at risk this sprint?"
- "Who is overloaded?"
- "Draft a status update for stakeholders."
- "List tickets without an assignee."

## 4. Data & context bundle

Built server-side per request (no caching in v1):

- **Project**: name, key, description, lead, status, archived flag.
- **Active sprint** (if any): name, goal, start/end, committed/completed points, incomplete count.
- **Tickets** (up to 200, ordered by rank): key, title, type, status, priority, assignee, points, labels, blocked flag, sprint membership.
- **Counts**: open tickets by status/type (computed).

### Token budget
- Hard cap ~8k tokens of context. Truncate ticket list (drop lowest-priority / oldest) if exceeded.
- System prompt stays in English; output language follows request locale (en/ja), matching existing AI tasks.

### Limitations
- No comment history, no wiki body, no attachment content in v1.
- Stale context: bundle is snapshotted at request time; edits mid-conversation are not reflected until next message.

## 5. Architecture

### New files
- `lib/ai/project-context.ts` — builds the context bundle (pure-ish, testable).
- `lib/ai/tasks.ts` — add `buildProjectChatPrompt(context, messages)`.
- `lib/ai/service.ts` — add `chatProject(workspaceId, projectId, messages, locale)`.
- `app/actions/ai.ts` — add `chatProjectAction`.
- `components/projects/project-chat-panel.tsx` — slide-over UI.
- `components/projects/project-chat-client.tsx` — client state wrapper (optional).

### Modified files
- `app/w/[ws]/p/[key]/board/page.tsx` — pass project context props; render trigger.
- `lib/ai/tasks.ts`, `lib/ai/service.ts`, `app/actions/ai.ts`.
- i18n: `messages/en.json`, `messages/ja.json` under `projectChat.*`.

### Permissions
- `assertCan(ctx, "ai:use", { workspaceId })` + project access (reuse `getScoped`).
- Rate limits: reuse `AI_RATE_LIMITS.useUser` / `useWorkspace`.

### Non-streaming
- Reuse `chatCompletion` from `lib/ai/client.ts`. Loading spinner while awaiting.

## 6. How to ask about a ticket or wiki

### Tickets
- Users can reference a ticket by key in the question (e.g. "Summarize ENG-12").
- The assistant's context already includes all project tickets, so it can answer from the bundle.
- Optional enhancement: detect ticket keys in the user message and append that ticket's full description (+ recent comments) to the context for that turn only (lazy detail fetch). Recommended for v1.1.

### Wiki pages
- v1: assistant knows wiki page *titles* linked to the project (if any) and can suggest reading them.
- Asking "what does the onboarding wiki say?" returns "I don't have page bodies yet" or a summary of titles.
- v1.1: fetch page body for explicitly referenced pages (by title/key) and include as context.

### Guardrails
- The assistant must not invent ticket keys, assignees, or dates not present in context.
- System prompt instructs: "If the answer isn't in the provided project data, say so."

## 7. UI layout

### Trigger
- Button in `PageHeader` actions area: icon `MessageCircle` + label "Ask AI" (hidden if AI not enabled for workspace).

### Panel (slide-over, right side)
- Width: 420px on desktop, full-width on mobile.
- Header: project key + "AI Assistant", close button.
- Body: scrollable message list. User messages right-aligned (primary tint), assistant left-aligned (card). Timestamps optional.
- Footer: textarea (auto-grow, max 4 lines) + send button. Enter to send, Shift+Enter newline.
- Empty state: suggested prompt chips.
- Loading: assistant bubble with spinner.
- Error: inline error with retry.

### Accessibility
- Focus trap while open; Escape closes; aria-live for new messages.

## 8. Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Context too large → provider 400 / cost | Hard token cap + truncation; log truncated count. |
| Hallucinated ticket data | System prompt constraints; include "say if unknown". |
| Permission leak (viewer sees restricted project) | `getScoped` + `ai:use` check before building context. |
| Rate abuse | Reuse existing rate limits. |
| Provider latency → poor UX | Non-streaming with spinner; 30s timeout (existing). |
| Prompt injection via ticket titles | Titles truncated; treated as data in system prompt, not instructions. |
| Cost | Per-user + per-workspace rate limits already exist. |

## 9. Testing

- Unit: `project-context.ts` truncation + formatting.
- Unit: prompt builder output shape.
- Action: permission denied, AI disabled, rate limit.
- Component: panel open/close, send message, error retry (mock action).
- E2E (optional): seeded project, ask question, assert reply renders.

## 10. Rollout

1. Implement service + action + context builder with tests.
2. Add UI panel + trigger, gated by AI enabled.
3. i18n strings (en + ja).
4. Docs: update `docs/features.md` and user guide.

## 11. Versioning

### v1 (this plan)
- Slide-over panel on the project board page.
- Ephemeral conversation (client state only).
- Non-streaming.
- Context: project metadata + tickets + active sprint.

### v2 (future release) — full-screen chat
- Dedicated route `/w/[ws]/p/[key]/chat` with full-width layout.
- Persisted conversation history (new DB tables: `project_chat_conversations`, `project_chat_messages`).
- Conversation list + rename/delete, resume previous chats.
- Streaming responses.
- Richer context: wiki page bodies, ticket comments, attachments (opt-in).
- Cross-project / workspace-wide chat entry point.

v1 is intentionally built so its components (context builder, service, action) are reusable by v2; only the UI shell and persistence layer are added in v2.

## 12. Open questions

- Should the panel remember draft input across open/close? (Suggest: yes, in component state.)
- Should there be a "Regenerate" button? (Suggest: yes.)
- Max conversation length before trimming? (Suggest: 20 messages.)