# Easier issue and wiki management

Feature proposal for SAR-dev/agile (`develop`) · 24 December 2026 · Draft

## Goal

Work often starts in a comment or a wiki page and then has to be retyped as an issue. The aim is to turn that text into tracked work in a few seconds, and to keep a link back to where it came from.

## What already exists

These do not need to be built again:

- A comment can be added to a private to-do list.
- Meeting action items can be converted into issues.
- Typing `#` in the wiki editor inserts a live issue chip.
- Issue pages already look up the wiki pages that mention them.

We found no way to create an issue from a comment or from selected text.

## Proposed features

| # | Feature | Value | Size |
|---|---|---|---|
| 1 | Create issue from a comment | High | Medium |
| 2 | Create issue from selected text | High | Medium |
| 3 | Turn checklist items into issues | Medium | Medium |
| 4 | Add a comment or selection to an existing issue | Medium | Small |
| 5 | Show similar issues while creating | Medium | Small |
| 6 | Save a discussion's outcome to the wiki | Medium | Large |

Sizes are rough relative estimates.

## 1. Create issue from a comment

This works on issue comments and wiki page comments.

**Flow**

1. Open the comment's **⋯** menu and choose **Create issue**.
2. The normal create dialog opens, already filled in.
3. Check the fields and press **Create**.
4. A toast shows the new key with an **Open** link. The comment shows a chip such as *Created ENG-57*.

**What is filled in**

| Field | Value |
|---|---|
| Title | First sentence of the comment, up to 255 characters |
| Description | The quoted comment, its author and a link back |
| Project | The current issue's project; on wiki pages, the space's linked project, otherwise the user chooses |
| Type | Task |
| Assignee | Empty |
| Relation | On an issue comment, a **relates to** link to the original issue, with an option for **subtask** where the type rules allow it |

Nothing is created until the user confirms.

**Done when**

- The action appears only for people who can create issues in at least one project.
- The new issue and the source link are saved in one transaction.
- A double click creates one issue.
- A second, deliberate issue from the same comment is allowed, after showing the existing one.
- Editing or deleting the comment does not change the issue.

## 2. Create issue from selected text

Select text in a wiki page or issue description and choose **Create issue** from the selection menu. The first line becomes the title and the selection becomes the description.

In edit mode, offer to replace the selection with an issue chip. The change is published with the page as usual. In read mode, create the issue and leave the page unchanged.

Selecting several list items offers **One issue** or **One issue per item**, with a preview before anything is created.

## 3. Turn checklist items into issues

Add **Convert to issue** to issue checklist items and wiki task list items.

- From an issue, create a subtask if the type rules allow it, otherwise a related issue.
- Replace the converted item with the issue chip, so it is not tracked twice.
- Offer **Convert all unchecked items** with a preview.

## 4. Add to an existing issue

Next to **Create issue**, offer **Add to existing issue**. The user searches by key or title, and the quoted text is posted as a comment with a link to the source. This avoids duplicates when the problem is already tracked.

## 5. Show similar issues

While the user types a title, show up to five open issues with similar titles from projects they can view. It is a suggestion only and never blocks creation. The database already has a trigram index on issue titles.

## 6. Save a discussion to the wiki

On a closed or pinned thread, offer **Save to wiki**. The user picks a page, edits a short summary and adds it as a draft with a link to the thread. A person publishes it. AI drafting can be an option later for workspaces that have it configured.

## Technical approach

**One shared source link.** Add a table that records where an issue came from, for features 1 to 3.

| Column | Purpose |
|---|---|
| `issue_id` | The issue that was created |
| `source_type` | Issue comment, page comment, page, description or checklist item |
| `source_id` | The source record |
| `request_id` | Unique per dialog submit, to stop double creation |
| `created_by`, `created_at` | Audit |

**Reuse the meeting conversion pattern.** `createIssueFromActionItem` in `lib/meetings/write.ts` already creates the issue inside a transaction, records where it came from and runs automations after commit.

**Permissions.** The user must be able to view the source and create in the target project. Check both on the server.

**Restricted content.** Copying from a restricted page or project can show it to a wider group. Warn before creating, and hide the source title and link from people who cannot view the source.

**Attachments and images.** An attachment can have only one parent. Copy the file to the new issue instead of moving or sharing the record, and count it against the storage quota.

**Languages.** Add every label in English and Japanese.

## Delivery order

1. **Before starting:** fix the two editing bugs from the database review. Issues with a deleted parent, or an assignee who has left, cannot currently be edited.
2. **Release 1:** features 1 and 4, with the source link table.
3. **Release 2:** features 2 and 3.
4. **Release 3:** features 5 and 6.

## How to tell if it helps

- Share of new issues created from a comment, page or checklist
- How many of those are closed as duplicates
- How often the dialog is opened and then cancelled

The first two can be counted from the source link table and issue data. Cancellations would need a separate event.

## Open questions

1. Should creating an issue from a comment also post an automatic reply in the thread?
2. Should the comment's author be added as a watcher?
3. Should the default type be set per project?
4. Should the REST API accept a source link too?

---

## Deep verification update (2026-12-24, HEAD `adee6fd1`)

Every claim and technical assumption was checked against the current tree. No application code was changed.

### "What already exists" — all four confirmed (some understated)

- Comment → private to-do: `components/todos/use-add-to-todo.tsx:11-45` shared hook; wired in `components/issues/comment-item.tsx:124,272-279` and `components/wiki/page-comment-thread.tsx:59,162-168`; also available on issues, pages and My day.
- Meeting action item → issue: `lib/meetings/write.ts:181-235` `createIssueFromActionItem`, `app/actions/meetings.ts:173-179`, `db/schema/meetings.ts:82`.
- `#` live issue chip: `components/wiki/editor/issue-suggest.tsx:93-114`, also in issue descriptions, both comment composers and the to-do editor (`components/wiki/editor/editor-shell.tsx:46-47,92,105,130`, `components/issues/comment-editor.tsx:84,108`).
- Issue → mentioning wiki pages: `lib/wiki/read-model.ts:294-330` `issueBacklinks` (ACL-filtered), `components/issues/issue-mentioned-in.tsx:8-24`.
- No create-issue action exists on comment menus (`components/comments/comment-actions.tsx:34-98`, `components/issues/comment-item.tsx:269-317`, `components/wiki/page-comment-thread.tsx:159-205`) or selection menus (`components/wiki/editor/bubble-menu.tsx:17-67`, `components/wiki/page-view.tsx:366-376`).

### Corrections to the proposal

1. **No `project_spaces` table.** The link is `spaces.project_id` (`db/schema/wiki.ts:39-40`, nullable FK, one space → at most one project, one project → many spaces), read/written via `lib/projects/docs.ts:12-31,49-77`.
2. **`subtask` is not a link relation.** `issue_links.type` is `blocks | relates | duplicates` (`db/schema/enums.ts:14`, `lib/issues/links.ts:15-28`); `subtask` means `type: "subtask"` + `parentId` in the same project where the parent's type has `parentRule: "epic_child"` (`lib/workspaces/issue-types.ts:26,28`, `lib/issues/validate.ts:73-83`). `validateParent` also rejects deleted parents, so subtasks of archived issues are impossible (database-review finding 1).
3. **"One transaction" conflicts with `linkIssue`.** `linkIssue` (`lib/issues/links.ts:64-136`) runs its own transaction, requires `issue:edit` on the source, enforces canonical ordering (`relates` lower-UUID-first) and duplicate checks, and fires `issue.linked` after commit. It cannot be nested in `createWithin`; inserting the link inside creation requires reimplementing those rules.
4. **Trigram index exists, similarity helper does not.** `issues_title_trgm_idx` (`0002_custom_objects.sql:161`) exists, but `searchIssues` (`lib/issues/links.ts:176-208`) is substring/FTS with `updatedAt` ordering and all statuses, and `globalSearch` excludes `inTriage` (`lib/search/service.ts:212`). Feature 5 needs a new open-only, restricted-project-safe similarity query (`title <% term` / `similarity()`), plus attention to database-review finding 6 (unindexed joined-key OR branch) and short/Japanese terms.
5. **Single `source_id` uuid is insufficient.** Wiki TipTap `taskItem` nodes have no stable id; issue checklist `label` is plain `text` (`db/schema/issues.ts:233`) and cannot hold a chip node. Feature 3 needs a new column (e.g. `linked_issue_id`) or row replacement, plus node ids or `(pageId, path)` for wiki task items.
6. **`#` chip suggestion is wider than the wiki editor** (see above).
7. **`pageDrafts` are per-user edits of an existing page** (`db/schema/wiki.ts:200-218`, `pageId NOT NULL`), not standalone draft pages; `createPage` publishes immediately (`lib/wiki/pages.ts:211-256`). Also **closed and pinned are mutually exclusive** (closing unpins, `lib/comments/mutations.ts:48-60`, `lib/wiki/page-comments.ts:88-94`), and both need write rights.
8. **Attachment copy is more than a new row.** Parent constraint `num_nonnulls(...) = 1` (`0016_attachment_meeting_owner.sql:7`) forbids sharing; copy must go through `requestUpload`/`confirmUpload` with `attachment:upload`/`page:edit`, blocked extensions, MIME sniffing, virus scan, image processing and quota (`lib/attachments/shared.ts:89-214`, `lib/attachments/upload.ts:48-284`). Inline `/api/attachments/<id>/download` URLs in copied rich text must be rewritten to the new ids or images break. Database-review finding 3 (25 MiB DB cap vs 1 GiB config) must be fixed first for large files.
9. **Meeting conversion caveat.** Provenance is `meetingActionItems.issueId` + `createdFromMeeting` event payload, not a reusable source-link service; `finishCreate` failures after commit are swallowed (`lib/meetings/write.ts:225-232`).
10. **"Can create issues in at least one project" needs a new helper.** `createIssueOptions` (`lib/issues/options.ts:51-53`) filters by `project:view`, which includes restricted-project **viewers** who cannot create issues (`can.ts:239`).
11. **"Created ENG-57" chip needs read-model work.** No `createdIssues` field/join exists in `lib/comments/types.ts:16-35`, `lib/comments/to-data.ts:19-47` or `lib/wiki/types.ts:215`.

### Hidden constraints and blockers

| Severity | Item |
|---|---|
| **High** | **Source-link content leakage is deeper than hiding the link.** Quoting a restricted comment/selection into `issue.descriptionJson`/`descriptionText`, `issue_events.payload`, notifications, webhooks (`lib/automations/triggers.ts:45-48`) and search indexes (`issues_title_trgm_idx`, `issues_description_trgm_idx`, `issues_search_idx`) permanently stores that text in the target issue's visibility domain. Redaction/blocking must happen at creation (or restrict the target to the source's ACL), plus read-time filtering for any chip (precedents: `lib/todos/visibility.ts:12-25`, `lib/wiki/page-visibility.ts:44-52`). |
| **High** | **Viewer role conflicts.** `can.ts:239` returns `false` for `eff === "viewer"` on `issue:create`, `issue:edit`, `issue:comment`, `attachment:upload`; `linkIssue` requires `issue:edit` on source (`lib/issues/links.ts:71`), target creation needs `issue:create` (`lib/issues/create.ts:58`), feature 4 needs `issue:comment` (`lib/comments/mutations.ts:73`). |
| **High** | **Double-creation.** `request_id` needs a unique actor-scoped index with "return existing issue on conflict" (precedents: `lib/todos/service.ts:137-151`, `lib/import/refs.ts:15-34`) and source-row locking (`lib/meetings/write.ts:193-198`); must *not* be unique on `(source_type, source_id)` since a second deliberate issue is allowed. |
| **Medium** | **Automation/webhook ordering.** `finishCreate` fires `fireIssueCreated` (`lib/issues/create.ts:224`) before any post-create `linkIssue`/`fireIssueLinked`, so `issue.created` rules see an unlinked issue; a separate post-commit link transaction can leave an unlinked issue on crash. |
| **Medium** | **Feature 3 schema/UI gaps.** `components/issues/checklist.tsx:43-239` has no per-item menu and must respect `CHECKLIST_LIMIT=100` / `CHECKLIST_LABEL_MAX=500` (`lib/issues/checklists.ts:11-12`); wiki `taskItem` conversion requires rewriting `pages.contentJson` through `saveDraft`/`publish` (`lib/wiki/drafts.ts:253-272`) with version-merge handling. |
| **Medium** | **Feature 2 split mechanisms.** Wiki read mode uses sanitized HTML + floating "Comment on selection" (`components/wiki/use-wiki-page-content.ts:52-59,135-156`, `components/wiki/page-view.tsx:366-376`, 1000-char quote cap); edit mode uses TipTap `EditorBubbleMenu`, rendered only when `editable` (`components/wiki/editor-shell.tsx:195`), so issue description read mode has no selection menu at all. Replacing a selection with an `issue` node needs a TipTap transaction respecting `wikiContentJsonSchema`. |
| **Medium** | **Quoting limits.** Comments: `MAX_COMMENT_TEXT = 10000` and restricted rich-text node set (`lib/comments/mutations.ts:22,30-42`, `lib/comments/rich-text.ts:10-24`). Issues: title 1–255, description ≤20000 (`lib/issues/schemas.ts:32,54`). A comment with only an image/chip yields an empty plain-text title (`lib/comments/rich-text.ts:93-130`), needing a fallback; permalink format already exists (`lib/todos/sources.ts:28,113`). |
| **Medium** | **Space→project default** (`spaces.project_id`) is nullable and may point to a project the user cannot `issue:create` in, or to a public project linked from a private space (`lib/projects/docs.ts:13-15` warns about leakage). Re-check `issue:create` and fall back to a creatable-project picker. |
| **Medium** | **New source-link table needs more columns/conventions:** `workspaceId` or joined scoping, `sourceType` pgEnum in `db/schema/enums.ts` + migration, unique `request_id`, indexes on `(source_type, source_id)` and `created_by`, `created_by` FK `onDelete: "restrict"` (as `issueLinks.createdBy`), and **no FK on source** so source edits/deletes don't affect the issue (`db/schema/todos.ts:10-11`). New actions need `defineAction` + `refreshWorkspacePages()` (`app/actions/_define.ts:14-39`); mock API needs no changes for new mutations (`AGENTS.md`). |
| **Low** | Feature 4 reuses `lib/comments/mutations.ts:136-145`, so posting as a comment sends watcher/mention notifications and fires `fireCommentAdded` webhooks/automations. Feature 6 AI option requires workspace AI settings (`lib/ai/settings-service.ts:58-67`, `can.ts:129`); `AGENTS.md` notes no workspace AI settings fixture in the mock API. `components/comments` is not in `i18n/migrated.json`, but `components/issues` and `components/wiki` are. |

### "Before starting" cross-check

Both database-review editing bugs are **still present** at `adee6fd1` and `6ce2ca93`: `lib/issues/update.ts:68` → `validateParent` (`lib/issues/validate.ts:65-72`) on every edit, and `lib/issues/update.ts:70-80` → `validateRefs` (`lib/issues/validate.ts:104-113`) on every edit. Related database-review findings 3, 4, 5, 6, 7 and 8 also remain open.
