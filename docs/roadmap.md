# Roadmap: remaining work

Completed phases and shipped OpenProject-inspired additions were removed from this document on 2026-12-16. See `docs/features.md`, the GitHub releases, and git history for what landed. Only work that is still pending or deferred is listed here.

## Remaining approved additions

Evaluated against OpenProject's feature set on 2026-12-15 (yes/no per item). Effort: **S** ≤ 1 day, **M** 2–3 days, **L** ~1 week, **XL** multi-week/spike. Priority: **P1** build first, **P2** next, **P3** when time allows. Status: **Pending**, **Deferred**.

| Feature                                          | Priority | Effort | Status   | Shape                                                                                                           |
| ------------------------------------------------ | -------- | ------ | -------- | --------------------------------------------------------------------------------------------------------------- |
| Semantic search, phase 1 (AI expansion over FTS) | P3       | M      | Pending  | Query expansion + highlighting/summarization via the workspace AI provider over the existing `tsvector` search. |
| Semantic search, phase 2 (vector embeddings)     | Deferred | XL     | Deferred | pgvector-backed embeddings over issues/wiki/comments; only if phase 1 proves insufficient.                      |

## UI components: `/showcase` first

Per `docs/architecture.md`, UI changes start in the `/showcase` catalogue (`app/showcase/`) with demo data, before any route uses them. Each item below lists the demos for that item, in priority order, and the showcase file they belong in. Where a planned component name was built inline inside its section rather than as a separate export, the planned name is still listed. Reused primitives (`MonthCalendar`, `TransitionMatrix`, `SecretReveal`, `EventLog`, `IssueChip`, `BlockedBadge`, the due-date picker) are named where they apply rather than rebuilt.

**Every showcase section must:**

- Add strings to both `messages/en.json` and `messages/ja.json`, and make sure the namespace is in `SHOWCASE_NAMESPACES`.
- Use the `Section` wrapper with a short `nav` label so the side nav stays readable.
- Declare a `group` (one of the nine ids in `app/showcase/groups.ts`) so the chip bar can filter the page: sections outside the active group render nothing, and the DOM-discovered nav and jump-to select scope themselves automatically.
- Pass the no-horizontal-overflow check at 390px and 1280px (see `e2e/showcase-overflow.spec.ts`; wide content scrolls inside its own container).

### P3

**Semantic search, phase 1** — `generic-demos.tsx`, beside the command-palette section

- `ExpandedQueryChips`: AI-expanded terms the user can remove.
- `SearchResultSnippet`: highlighted excerpts.
- `AiSearchSummaryCard`: loading and provider-not-configured states.

Semantic search phase 2 (vector embeddings) is deferred and needs no UI.

## Explicitly not planned

These are recorded here so they are not re-litigated per phase (see `docs/decisions.md`):

- **Public signup** — invite-only stays.
- **Dark mode** — light Warm Paper stays the only theme.
- **Offline editing** — the PWA stays online-only; offline work needs its own design.
- **Real-time co-editing** — wiki pages stay explicit-save with drafts and versions; no Yjs/WebSocket service.
- **AI chat assistant** — BYO AI drafting stays the only AI surface.
- **Native mobile apps** — the installable PWA is the mobile story.
- **Third-party plugin marketplace** — Phases 7–8 (API/webhooks) are the extension points.
- **Per-role transition matrix** — workflow transition rules are per issue type only (descoped 2026-12-15); role-based edge restrictions are not planned unless a concrete need appears.
