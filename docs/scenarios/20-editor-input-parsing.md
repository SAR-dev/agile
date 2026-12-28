# 20 — Editor input parsing: wiki, ticket description and comments

**Duration:** ~6 minutes · **Type:** Editor safety & fidelity · **Roles:** workspace owner, member

## The story

A user pastes Markdown, raw HTML and hostile links into the wiki editor, a ticket description and a comment composer. We check that each surface parses only what it supports, escapes what it cannot, rejects unsafe documents on save, and renders stored content inertly.

## Before you record

1. Start from the base seed (`pnpm seed`); workspace `demo`, `DEMO`, space `DOCS`.
2. Have `owner@example.test` signed in and an empty ticket + wiki page ready.
3. For negative API cases, a write API token or browser DevTools is handy (server actions reject bad documents too).

## Scene 1: Markdown paste in the wiki editor (0:00–1:30)

**Screen:** New page in `DOCS` → editor.

**Do**
1. Paste a Markdown block containing: `# Heading`, `**bold**`, `*italic*`, `` `code` ``, a fenced code block, a bullet list, `- [ ] task`, a Markdown link `[docs](https://example.com)`, a table, a `> quote`, raw `<script>alert(1)</script>`, and `[bad](javascript:alert(1))`.
2. Show the heading, bold/italic/code, list, table and safe link become real nodes; the task item becomes a checkbox; raw HTML stays as literal escaped text; `javascript:` is not turned into a clickable link.
3. Publish and reload; show the same safe structure persists and no script executes.

**Say:** "Paste is opt-in Markdown conversion with the same whitelist the server validates on save: unknown markup is displayed as text, never executed, and unsafe protocols never become links."

## Scene 2: Ticket description parsing (1:30–3:00)

**Screen:** `DEMO-2` description editor.

**Do**
1. Type or paste text with `@member@example.test` (mention node), `#DEMO-3` (ticket chip), a bold/italic/code run, a safe link and `<img src=x onerror=alert(1)>`.
2. Save and reload: show the mention resolves to a person, the ticket chip shows live status, formatting persists, and the HTML tag is inert literal text.
3. Try inserting an unsafe `javascript:` link via the link toolbar and show it is rejected; confirm `checkContentJson` rejects an unsafe `href`, an invalid `mention` or `ticket` attribute, and over-deep/too-large documents.

**Say:** "Ticket descriptions share the validated TipTap document format: mentions, ticket chips and formatting are parsed into typed nodes, while anything outside the schema is refused before it is stored."

## Scene 3: Comment editor subset (3:00–4:30)

**Screen:** Comment composer on `DEMO-2`.

**Do**
1. Paste Markdown with a heading, a task list, a table and a panel; show those blocks are **not** created in a comment (the comment subset allows paragraphs, lists, blockquotes, code blocks, inline images and ticket chips only).
2. Write a comment with bold/italic/strike/inline code, a bullet list, a safe link, `@member@example.test` and `#DEMO-3`; submit and reload to show every supported node renders.
3. Show `checkCommentJson` rejects a comment document containing a `heading`, `panel`, `table` or `underline` mark, and that an empty comment is refused with `A comment cannot be empty.`

**Say:** "Comments keep a tighter formatting set than pages and descriptions — the client editor and the server validator agree on exactly which nodes and marks are allowed."

## Scene 4: Rendered content is inert (4:30–5:30)

**Screen:** Wiki page, ticket description and comment.

**Do**
1. Try a pasted `<script>`, `javascript:` link and remote `<img>` URL in all three editors.
2. Show no alert dialog fires, no script tag exists in the rendered DOM, unsafe links stay plain text, and remote images never load as inline `<img>` (inline images are attachment-download URLs only).

**Say:** "Every surface is validated twice — on input and on save — so pasted content is never a script injection vector or a way to load off-site images."

## Expected results

- Markdown paste converts supported syntax in the wiki editor; raw HTML and unsafe links stay escaped text.
- Mentions and ticket chips parse into typed nodes in ticket descriptions and comments, with live resolution.
- Comment subset rejects headings, tables, panels, task lists and underline marks; empty comments are refused.
- `checkContentJson` / `checkCommentJson` reject unsafe hrefs, malformed attributes, unsupported nodes and oversized documents; rendered storage is inert.

## Feature combinations exercised

Wiki editor · ticket description editor · comment editor · Markdown paste · TipTap JSON validation · safe link protocols · attachment-only images · mentions · ticket chips · XSS inertness.

## Known errors / corrections (QA 2026-12-28)

None found on the first execution; see the QA log for the exact checks run.
