# Roadmap: remaining work

What is still planned. For what already exists, see `docs/features.md` and the GitHub releases.

## Remaining additions

Effort: **S** ≤ 1 day, **M** 2–3 days, **L** ~1 week, **XL** multi-week/spike. Priority: **P1** build first, **P2** next, **P3** when time allows. **(last)** marks items to implement after everything else.

| Feature                                          | Priority  | Effort | Shape                                                                                                           |
| ------------------------------------------------ | --------- | ------ | --------------------------------------------------------------------------------------------------------------- |
| Semantic search, phase 1 (AI expansion over FTS) | P3 (last) | M      | Query expansion + highlighting/summarization via the workspace AI provider over the existing `tsvector` search. |
| Semantic search, phase 2 (vector embeddings)     | (last)    | XL     | pgvector-backed embeddings over issues/wiki/comments; only if phase 1 proves insufficient.                      |

### Richer tickets

Descriptions and wiki pages share one editor, so editor blocks work in both.

| Feature     | Priority  | Effort | Shape                                                                                                             |
| ----------- | --------- | ------ | ----------------------------------------------------------------------------------------------------------------- |
| Figma embed | P2 (last) | M      | Paste a frame link to preview it and open it in Figma; plain link card if it cannot load. Figma access rules apply. |

- Every new editor block passes the content validator and sanitizer.
- Check the content security policy before adding external frames.
- Math formulas and PlantUML may follow if teams ask.

### Editor

The toolbar, bubble menu, `/` menu, image paste and drop, and draw.io already exist.

| Feature           | Priority  | Effort | Shape                                                                                   |
| ----------------- | --------- | ------ | --------------------------------------------------------------------------------------- |
| Table of contents | P2 (last) | M      | Built from headings, updates as they change, click to jump.                             |
| Drag handle       | P2 (last) | M      | Move paragraphs, lists, tables and other blocks, with a visible drop position and undo. |

## UI components: `/showcase` first

Per `docs/architecture.md`, UI changes start in the `/showcase` catalogue (`app/showcase/`) with demo data, before any route uses them. Each item lists the demos for it, in priority order, and the showcase file they belong in. Where a planned component name was built inline inside its section rather than as a separate export, the planned name is still listed. Reused primitives (`MonthCalendar`, `TransitionMatrix`, `SecretReveal`, `EventLog`, `IssueChip`, `BlockedBadge`, the due-date picker) are named where they apply rather than rebuilt.

**Every showcase section must:**

- Add strings to both `messages/en.json` and `messages/ja.json`, and make sure the namespace is in `SHOWCASE_NAMESPACES`.
- Use the `Section` wrapper with a short `nav` label so the side nav stays readable.
- Declare a `group` (one of the nine ids in `app/showcase/groups.ts`) so the side nav lists the section under that group's heading (groups in the order of `SHOWCASE_GROUPS`). The nav's search box narrows the list by section or group name, and the mobile jump-to select is grouped the same way; the page itself always shows every section.
- Pass the no-horizontal-overflow check at 390px and 1280px (see `e2e/showcase-overflow.spec.ts`; wide content scrolls inside its own container).
- Where a component has adjustable props, add a playground next to its gallery (`app/showcase/playground-demos.tsx`, built with `defineControls` from `app/showcase/playground.tsx`). Playgrounds are optional per component and never replace the static gallery. The page is public: demo data only, and text controls only change the preview.

**Richer tickets** — `issues-demos-extra.tsx`

- `FigmaEmbed`: including unsupported and failed-load states.
- `AudioRecorder`: recording and unsupported-browser states (the player states are built).

**Editor** — `wiki-demos-extra.tsx`

- `TableOfContents`, `BlockDragHandle`.
