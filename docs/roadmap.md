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

✅ implemented. 🟡 partly implemented.

| Feature                                | Priority  | Effort | Shape                                                                                                                                                                                                                                                                                                          |
| -------------------------------------- | --------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ✅ Code highlighting                   | P1        | S      | Language picker with plain-text fallback, copy button, horizontal scroll for long lines (TipTap code block with `lowlight`).                                                                                                                                                                                   |
| ✅ Screenshot annotation               | P1        | L      | Arrows, boxes, text, crop and blur on a pasted or attached image, with undo before saving.                                                                                                                                                                                                                     |
| ✅ Mermaid diagrams                    | P1        | M      | Flowchart, sequence, state and entity diagrams; source editor with live preview and clear syntax errors.                                                                                                                                                                                                       |
| ✅ Video attachments                   | P2        | M      | Drag-and-drop upload and in-ticket player with seek and full screen; download link for unsupported formats.                                                                                                                                                                                                    |
| ✅ Collapsible sections                | P2        | S      | Editable title, closed by default when reading; holds text, code and images.                                                                                                                                                                                                                                   |
| ✅ Video resize and compression        | P2        | M      | Re-encode uploaded videos to a per-context max width/height and quality set by an admin in separate video-processing settings (its own section, not the image-processing page). Use an ffmpeg package (e.g. `ffmpeg-static` with a thin wrapper); the compressed file replaces the original, which is deleted. |
| ✅ Video compression in the background | P2        | M      | Uploads return at once with the original; a worker job compresses it and swaps the file.                                                                                                                                                                                                                       |
| Figma embed                            | P2 (last) | M      | Paste a frame link to preview it and open it in Figma; plain link card if it cannot load. Figma access rules apply.                                                                                                                                                                                            |
| ✅ Excalidraw                          | P3        | L      | Shapes, arrows, freehand and text, saved in the ticket and editable later.                                                                                                                                                                                                                                     |
| ✅ Screen recording                    | P3        | L      | Record a tab, window or screen with optional microphone (`MediaRecorder`); preview, then attach or discard.                                                                                                                                                                                                    |
| ✅ Audio record, upload and play       | P2        | M      | Record from the microphone, upload or paste an audio file, and play it inline with seek and speed controls; unsupported formats keep a download link. Recordings count against the workspace storage quota.                                                                                                    |
| ✅ Per-kind upload size limits         | P2        | S      | Separate max file size for images, video, audio and other attachments, set by an admin per context, instead of one limit for every file.                                                                                                                                                                       |

- Every new editor block passes the content validator and sanitizer.
- Check the content security policy before adding external frames.
- Video and recordings count against the workspace storage quota.
- Compressed videos replace their original: the uncompressed file is not kept.
- Screen recordings are previewed before they are attached, and go through the video upload limit (25 MB by default), so long captures need that limit raised.
- Audio plays in issue descriptions and wiki pages like video; attachment-list and comment audio stay download links.
- Video plays in issue descriptions and wiki pages; attachment-list and comment videos stay download links. Files over the per-file upload limit (25 MB by default, set per context by an admin) are refused, so larger videos need that limit raised.
- Blur is written into the saved image, and the unblurred original is not kept.
- A sketch is saved as an SVG attachment with the Excalidraw scene embedded, so the page only ever stores an attachment id. Fonts are self-hosted in `public/excalidraw-assets` (see its README), and the CSP gains `'wasm-unsafe-eval'` because Excalidraw subsets fonts with WebAssembly when exporting. CJK text in a sketch uses the viewer's system font.
- Math formulas and PlantUML may follow if teams ask.

### Analytics

Burndown, velocity, cumulative flow and the dashboard already exist. Most of these reports can use data already stored. "In progress" and "Done" mean status categories.

| Feature                    | Priority | Effort | Shape                                                                                                          |
| -------------------------- | -------- | ------ | -------------------------------------------------------------------------------------------------------------- |
| ✅ Aging work in progress  | P1       | S      | Open tickets ordered by time since work started, grouped by status; highlight those older than a set limit.    |
| ✅ Cycle and lead time     | P1       | M      | Scatter chart with median and 85th percentile. Cycle: first "In progress" to "Done". Lead: creation to "Done". |
| ✅ Throughput              | P1       | S      | Tickets finished per week, split by type, over a chosen date range.                                            |
| ✅ Time in status          | P2       | M      | Total and median time per status; list of the longest waits.                                                   |
| ✅ Workload by assignee    | P2       | S      | Open tickets, estimates, due and overdue counts per person, including unassigned work.                         |
| ✅ Created vs resolved     | P2       | S      | Both counts per week on one chart, with a running open total.                                                  |
| ✅ Sprint commitment       | P2       | M      | Planned, completed, added, removed and carried-over work, compared across recent sprints.                      |
| ✅ Estimate vs logged time | P3       | M      | Difference per ticket and by type; missing values listed separately. Needs comparable units.                   |

- All reports: filters by project, type, assignee and date range; click through to the tickets; CSV export.
- Time metrics show median and 85th percentile.
- Per-person views are for balancing workload, not ranking people.

### Editor

The toolbar, bubble menu, `/` menu, image paste and drop, and draw.io already exist.

| Feature                                | Priority  | Effort | Shape                                                                                            |
| -------------------------------------- | --------- | ------ | ------------------------------------------------------------------------------------------------ |
| ✅ Table controls                      | P1        | S      | Add and delete rows and columns, merge and split cells, toggle the header row, delete the table. |
| ✅ More `/` commands                   | P1        | S      | Headings, lists, checklists, tables, code blocks and panels, searchable and keyboard-driven.     |
| ✅ @mentions in descriptions and pages | P1        | M      | Member search while typing; notify only newly mentioned people who can view the content.         |
| ✅ `#` issue shortcut                  | P2        | M      | Search by key or title and insert a live issue chip.                                             |
| Table of contents                      | P2 (last) | M      | Built from headings, updates as they change, click to jump.                                      |
| Drag handle                            | P2 (last) | M      | Move paragraphs, lists, tables and other blocks, with a visible drop position and undo.          |
| ✅ Highlight and text alignment        | P3        | S      | A small set of highlight colors; left, center and right alignment.                               |
| ✅ Emoji picker                        | P3        | S      | Type `:` and a name; choose by keyboard or mouse.                                                |

### Profile and account

| Feature          | Priority | Effort | Shape                                                                                                                                                                                                                                             |
| ---------------- | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ✅ Avatar upload | P2       | S      | Upload a picture, circle-crop it (zoom and pan inside a round mask with a live preview), then replace or remove it (PNG/JPEG/WebP); stored as an attachment and shown wherever `UserAvatar` renders, with the initials fallback when none is set. |

## UI components: `/showcase` first

Per `docs/architecture.md`, UI changes start in the `/showcase` catalogue (`app/showcase/`) with demo data, before any route uses them. Each item lists the demos for it, in priority order, and the showcase file they belong in. Where a planned component name was built inline inside its section rather than as a separate export, the planned name is still listed. Reused primitives (`MonthCalendar`, `TransitionMatrix`, `SecretReveal`, `EventLog`, `IssueChip`, `BlockedBadge`, the due-date picker) are named where they apply rather than rebuilt.

**Every showcase section must:**

- Add strings to both `messages/en.json` and `messages/ja.json`, and make sure the namespace is in `SHOWCASE_NAMESPACES`.
- Use the `Section` wrapper with a short `nav` label so the side nav stays readable.
- Declare a `group` (one of the nine ids in `app/showcase/groups.ts`) so the side nav lists the section under that group's heading (groups in the order of `SHOWCASE_GROUPS`). The nav's search box narrows the list by section or group name, and the mobile jump-to select is grouped the same way; the page itself always shows every section.
- Pass the no-horizontal-overflow check at 390px and 1280px (see `e2e/showcase-overflow.spec.ts`; wide content scrolls inside its own container).
- Where a component has adjustable props, add a playground next to its gallery (`app/showcase/playground-demos.tsx`, built with `defineControls` from `app/showcase/playground.tsx`). Playgrounds are optional per component and never replace the static gallery. The page is public: demo data only, and text controls only change the preview.

**Semantic search, phase 1** — `generic-demos.tsx`, beside the command-palette section

- `ExpandedQueryChips`: AI-expanded terms the user can remove.
- `SearchResultSnippet`: highlighted excerpts.
- `AiSearchSummaryCard`: loading and provider-not-configured states.

Semantic search phase 2 (vector embeddings) needs no UI.

**Richer tickets** — `issues-demos-extra.tsx`

- `FigmaEmbed`: including unsupported and failed-load states.
- `ScreenRecorder`: including the unsupported-browser state (built).
- `AudioRecorder`: recording and unsupported-browser states (the player states are built).

**Analytics** — `shared-ui-demos-extra.tsx`

- `ReportFilterBar`: shared by all reports.
- `AgingList`, `CycleTimeScatter`, `ThroughputChart`: including empty states.
- `TimeInStatusChart`, `WorkloadTable`, `CreatedResolvedChart`, `SprintCommitmentTable`, `EstimateVarianceTable`.

**Editor** — `wiki-demos-extra.tsx`

- `TableOfContents`, `BlockDragHandle`.

**Profile and account** — `settings-demos.tsx`

- `AvatarUploader`: empty (initials), uploaded, invalid type and oversized states.
