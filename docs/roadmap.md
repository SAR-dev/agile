# Roadmap

Work that is still planned. For what already exists, see [Features](features.md) and the GitHub releases.

## Priorities and effort

| Code | Meaning |
| --- | --- |
| **P1 / P2 / P3** | Build first / next / when time allows |
| **S / M / L / XL** | ≤ 1 day / 2–3 days / ~1 week / multi-week spike |
| **(last)** | Implement after everything else |

## Remaining additions

### Search

| Feature | Priority | Effort | Shape |
| --- | --- | --- | --- |
| Semantic search, phase 1 | P3 (last) | M | Query expansion plus highlighting and summarization through the workspace AI provider, over the existing `tsvector` search. |
| Semantic search, phase 2 | (last) | XL | `pgvector` embeddings over tickets, wiki pages and comments, only if phase 1 is insufficient. |

### Richer tickets

Descriptions and wiki pages share one editor, so new blocks work in both surfaces and must pass the content validator and sanitizer. Check the CSP before adding external frames.

| Feature | Priority | Effort | Shape |
| --- | --- | --- | --- |
| Figma embed | P2 (last) | M | Paste a frame link to preview and open it in Figma; fall back to a plain link card when it cannot load. Figma access rules apply. |
| Audio recorder | — | — | Recording and unsupported-browser states (player states already exist). |

### Editor

The toolbar, bubble menu, `/` menu, image paste and drop, and draw.io embed already exist.

| Feature | Priority | Effort | Shape |
| --- | --- | --- | --- |
| Table of contents | P2 (last) | M | Built from headings, updates as they change, click to jump. |
| Drag handle | P2 (last) | M | Move paragraphs, lists, tables and other blocks with a visible drop position and undo. |

## Showcase-first rule

New UI components start in the `/showcase` catalogue (`app/showcase/`) with demo data before any route uses them. Each section must:

- Add strings to `messages/en.json` and `messages/ja.json`, and include the namespace in `SHOWCASE_NAMESPACES`.
- Use the `Section` wrapper with a short `nav` label.
- Declare a `group` from `app/showcase/groups.ts` so the grouped side nav and mobile jump-to select list it.
- Pass the no-horizontal-overflow check at 390px and 1280px (`e2e/showcase-overflow.spec.ts`); wide content scrolls inside its own container.
- Show static variants once each (`app/showcase/variant-demos.tsx`), with no controls, since the page is public and uses demo data only.

The planned sections are `tickets-demos-extra.tsx` (`FigmaEmbed`, `AudioRecorder`) and `wiki-demos-extra.tsx` (`TableOfContents`, `BlockDragHandle`). Reused primitives such as `MonthCalendar`, `TransitionMatrix`, `SecretReveal`, `EventLog`, `TicketChip`, `BlockedBadge` and the due-date picker are extended where they apply rather than rebuilt.

Math formulas and PlantUML may follow if teams ask for them.
