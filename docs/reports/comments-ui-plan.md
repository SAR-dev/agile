# Comments and replies UI: plan

**Status:** proposed, not implemented.

**Goal.** One consistent, accessible comment experience across the three surfaces that have one today - issue (ticket) comments, wiki page comments and inline/anchored wiki comments - sharing the same row anatomy, metadata, action model and composer, while each surface keeps only the capabilities its data supports.

## Current state

| | Issue comments (`components/issues/comment-*`) | Wiki page comments (`components/wiki/page-comments.tsx`) | Inline / anchored (page view + showcase) |
| --- | --- | --- | --- |
| Composer | Rich TipTap with the `comment` preset, @mentions, attachments, inline images | Plain `Textarea` | Dialog `Textarea` with the selected quote |
| Body | Rich text (`CommentBody`), inline images, file chips, lightbox | Plain text (`whitespace-pre-wrap`) even though `body_json` is stored | Plain text |
| Replies | One level, latest-2 preview, "View all N", expand, load older, show fewer | Every reply rendered recursively as a full row; reply form only at depth 0 | Local demo state only |
| Edit | Root comments only (replies have no toolbar) | No UI, though `updatePageCommentSchema` exists | No |
| Delete | Own or moderator, confirm dialog | Own or `canManage`, confirm dialog | No |
| Reactions | Chips + emoji picker (project's emoji set) | None (no table) | None |
| Attachments | Chips, inline images, lightbox | Service accepts `attachmentIds`, UI offers none | None |
| Mentions | @ popover, notifications | Parsed and notified server-side, no UI | None |
| Resolve | Not supported | Root comments, resolve/reopen | Demo toggle |
| Permalink | `?comment=<id>#comment-<id>`, highlight, copy link | None | None |
| Paging | Root and reply cursors | Hard cap of 500, no paging | n/a |
| Order | Roots newest-first, replies oldest-first | Everything oldest-first | n/a |
| Anchor | n/a | Quote shown in the list, no marker in the text | Marker + popover in the showcase only |
| Tests | Service, rich text, paging component | Service only | None |

## Problems

1. **Two visual languages.** Wiki comments are a plain grey list; issue comments are a dense card with a floating toolbar. The same concept looks unrelated.
2. **Replies are second-class.** Issue replies cannot be edited, deleted, reacted to or linked; wiki replies are unbounded nested rows. There is no shared definition of a reply.
3. **The wiki surface is feature-thin despite backend support.** Rich bodies, mentions, attachments and edits already exist in the service/schema but not in the UI.
4. **Inline comments are not inline.** An anchored comment is created from a text selection but only appears at the bottom of the page as a quote; nothing marks the text in the reading view.
5. **Inconsistent ordering and metadata.** Wiki uses date-only oldest-first; issues use date-time newest-first.
6. **Duplicated copy and behaviour** across `issues`, `wikiPage` and `wiki` namespaces, with three delete confirmations, two reply forms and no shared tests.
7. **Mobile.** The issue toolbar only hides on `md+`, so it overlaps on narrow screens; the wiki reply input squeezes the send button.

## Principles

- **One kit, capability flags.** A shared comment kit owns layout and behaviour; each surface passes which actions and slots it supports, never re-implements the row.
- **Reading first.** Content is the loudest thing. Metadata is 11-12px muted; actions appear on hover/focus but are always visible on touch and reachable by keyboard.
- **Replies are flat.** One level only, everywhere: replies never nest, and a reply can be replied to by replying to its root (the current data model already enforces this for wiki).
- **No data regressions.** The issue comment feature set stays; wiki gains the same capabilities, backed either by what already exists or by an explicit schema addition.
- **One order everywhere.** Roots newest-first, replies oldest-first, composer above the list - the same on issues, wiki pages and anchored threads. A discussion reads the same wherever it lives.

## Proposed design

```
[avatar]  Author · 2h ago · edited · [Resolved]
          Rich body text …
          [attachment chips]
          [reaction chips]
          Reply  React  Copy link  Resolve  Edit  Delete
          └ [sm avatar] Author · 1h ago
            Reply body …
            Reply  React  Copy link  Edit  Delete
          View all 5 replies · Show older replies · Show fewer
          [reply composer]
```

- **Root vs reply variants.** Root: 28px avatar, full action row, reply list and reply composer. Reply: 20px avatar, compact meta, the same body renderer, its own action row, no nested replies.
- **Metadata.** Author `text-sm font-semibold`, `<time dateTime>` with a readable absolute timestamp in `title`, "edited" and deleted markers, a `Resolved` lozenge on resolved roots.
- **Resolved threads.** Muted card, resolved badge, thread collapsed by default with "Show thread"; Reopen is the primary action. Unresolved threads keep the full layout.
- **Deleted comments.** Tombstone row keeps the thread readable ("Comment deleted") with no actions.
- **Action model.** `Reply`, `React`, `Copy link`, `Resolve`, `Edit`, `Delete` are individual primitives; each surface passes the subset it can perform. Icons always carry `aria-label`s; the row is a `group` with `focus-within` support.
- **Reply list.** Latest two preview, "View all N replies", expand, "Show older replies" (cursor), "Show fewer". Same controls everywhere.
- **Composer.** One frame component with a rich or plain editor slot, submit/cancel, error line and a busy state. Issues keep the TipTap editor with mentions and uploads; wiki gets the same editor with the comment preset and mentions in phase 2.
- **Empty state.** One compact `EmptyState` per surface, with a focus-the-composer action.

## Shared kit

New `components/comments/` (feature-shared, not `components/ui` because it depends on issue/wiki domain pieces):

- `comment-row.tsx` - avatar, meta, body slot, reactions slot, attachments slot, action row, replies slot, tombstone/resolved variants.
- `comment-meta.tsx` - author, `<time>`, edited/deleted/resolved markers.
- `comment-actions.tsx` - the action primitives and the responsive hover/focus rule.
- `comment-reactions.tsx` - chips plus the emoji picker (moved from `comment-primitives.tsx`).
- `comment-reply-list.tsx` - preview/expand/older/fewer controls.
- `comment-composer-frame.tsx` - shared shell around either editor.
- `comment-empty.tsx` - compact empty state.

`components/issues/comment-item.tsx` becomes the issue composition of the kit (editor, attachments, lightbox, mutation context). `components/wiki/page-comments.tsx` becomes the wiki composition. Primitive names and props stay stable for the existing tests where possible.

## Phases

### Phase 1: Shared kit and visual pass (no behaviour change)

- Extract the kit from `components/issues/comment-*`; issue comments render through it with identical behaviour.
- Wiki threads render through the same row/meta/actions primitives (body stays plain text, actions stay reply/resolve/delete).
- Unify avatar sizes, spacing, meta typography, `<time>`, focus/hover rules and the empty state.
- Add a `/showcase` demo of the kit variants (root, reply, resolved, deleted, reactions, attachments, mobile).

**Done when:** issue comment tests and wiki comment service tests pass unchanged, and both surfaces look like the same product in screenshots.

### Phase 2: Wiki parity

- Rich composer: the shared comment editor with the `comment` preset and the mention popover.
- Render `bodyJson` with `CommentBody` (fall back to `bodyText` for old rows).
- Edit comment: add `updatePageCommentAction` and the UI (schema already exists).
- Attachment chips and upload in the composer (the service already validates `attachmentIds`).
- Reactions: add `page_comment_reactions` (mirroring `comment_reactions`) plus a toggle action and the shared chips.
- Reply preview/expand and cursor paging, matching the issue thread.
- Permalink and highlight (`?comment=<id>#comment-<id>`), copy link.
- Resolved threads collapsed behind a "Resolved (N)" section; the heading count includes replies.
- Move shared strings into a `comments` namespace and delete the duplicates.

**Done when:** a wiki comment can be written rich, mentioned, reacted to, edited, replied to and linked, with the same look as an issue comment.

### Phase 3: Anchored / inline comments

- Locate anchors in the rendered reading text and draw a marker/highlight with the thread popover (the showcase `InlineCommentPopover` is the visual reference), instead of only listing the quote at the bottom.
- Resolve/reopen from the popover; resolved anchors render muted and can be hidden.
- Keep the selection bubble + create dialog; handle anchors that no longer match the text by showing them in the list with the quote.
- Real reply POST from the popover (no local-only demo state).

**Done when:** selecting text, commenting, and reading/resolving that thread can all happen where the text is, and a moved/changed page never loses the thread.

### Phase 4: Issue comment polish

- Give replies the same actions as roots (edit/delete/react/copy link) through the kit.
- Align reply layout with wiki (compact meta, no nested branch).
- Improve the "N replies" paging controls and keep scroll position when loading older replies.
- Mobile pass: no toolbar overlap, 44px touch targets, composer usable at 390px.

**Done when:** issue replies behave like first-class comments and the mobile toolbar no longer covers the body.

### Phase 5: Consistency, i18n, tests, docs

- Remove dead strings and consolidate namespaces; update `en.json` and `ja.json` together.
- Component tests for the kit variants and both surfaces; extend the comments service tests for wiki edit/reactions; e2e for wiki comment → reply → resolve → edit, issue reply actions, and inline comment.
- Screenshots at 1280px and 390px in English and Japanese.
- Update `docs/features.md`, `docs/ui-checklist.md` if the patterns settle, and this report's status.

## Data and backend notes

- No change for issue comments.
- Wiki: `page_comment_reactions` table (`comment_id`, `user_id`, `emoji`, PK all three), `updatePageComment` action (schema exists), and cursor paging for the comment list (same shape as the issue comment paging). The mention/notification path already exists.
- Anchored comments reuse `page_comments.anchor_json` and `anchor_version_id`; no schema change.
- Attachments reuse the page attachment upload path; no new storage rules.

## Decisions

Unify everything the data can support; only genuinely surface-specific things stay different.

1. **One ordering:** roots newest-first, replies oldest-first, composer at the top on every surface. Wiki switches from chronological.
2. **Same actions everywhere:** Reply, React, Copy link, Edit and Delete on roots *and* replies. Resolve/Reopen is an extra action shown only where a resolved state exists (wiki threads; issues have none).
3. **Wiki gets the full composer:** the same comment editor as issues - rich text with the `comment` preset, @mentions, inline images and attachments.
4. **Wiki gets reactions:** add `page_comment_reactions` (mirroring `comment_reactions`) in phase 2 rather than leaving reactions issue-only.
5. **Same reply model:** one level, latest-2 preview, expand, older/newer paging, on both surfaces.
6. **Same metadata and affordances:** avatar sizes, `<time>` with an absolute tooltip, edited/deleted markers, permalinks with highlight, attachment chips, lightbox for images.
7. **Inline comments join the same kit:** anchored threads use the same row/popover components and are marked where the text is (phase 3).
8. **What stays different:** the issue surface keeps its Comments/Activity tabs; wiki keeps resolved threads, anchored quotes and the selection-to-comment flow; the issue sheet and full issue page share one composition.

## Risks

- **Regression surface.** Issue comments are heavily tested but behaviour lives in a 486-line component; phase 1 must be a pure extraction with the existing tests before any visual change.
- **Two sources of truth.** Wiki comments have their own service, table and attachment path; sharing the kit must not accidentally route wiki writes through issue actions.
- **Anchor drift.** Inline markers depend on locating stored text offsets in rendered HTML; the fallback to the list is essential.
- **Schema creep.** Reactions and paging on wiki comments are real migrations, not UI work; keep them in their own commits.
- **i18n churn.** Moving keys between namespaces touches many files; do it once in phase 5, not per component.
