# Migrating from Jira and Confluence

Status: design proposal. Audience: maintainers and operators preparing a self-hosted instance.

This document describes how to import an existing Jira project and Confluence space into one Agile workspace. It covers the source formats, the mapping onto our schema, the conversion of rich text, the import pipeline and the invariants an importer must respect.

It describes a one-off, offline importer run from the CLI. It is not a live integration, so the "third-party integrations" non-goal in `docs/decisions.md` still holds.

## 1. Goals and non-goals

**Goals**

- Import a Jira project (issues, comments, attachments, links, watchers, labels, sprints) and a Confluence space (pages, version history, comments, attachments) into one workspace.
- A dry-run that prints what would be created, skipped or mapped before anything is written.
- Idempotent and resumable: re-running the same import never duplicates rows and continues after a failure.
- Keep authorship and timestamps where the target schema allows it.
- A machine-readable error report for every item that could not be imported.

**Non-goals**

- Live or two-way sync with Atlassian.
- Jira workflows, screens, custom-field definitions, permission schemes, or apps and macros beyond the mapped subset.
- Preserving Jira issue keys verbatim (our keys are project-scoped and allocated from `projects.next_issue_number`).
- Importing Atlassian sessions, passwords, 2FA state or permission schemes.

## 2. Sources

There is no single "export everything as clean JSON" API. A migration combines three channels: the REST APIs (fidelity, incrementality), the CSV/XML search exports (flat data, comments) and the site/space backup (attachments, history).

### 2.1 Jira

| Source                  | What it gives                                                                                                                                      | Use it for                   |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| REST API v3 (Cloud)     | Issues with **ADF** rich text, comments, changelog, links, watchers, attachments, worklogs; sprints via the separate Agile API (`/rest/agile/1.0`) | Primary structured import    |
| REST API v2 (Server/DC) | Same resources with the classic `startAt`/`total` paging; rich text is **wiki markup/plain strings**, not ADF                                      | Primary import on DC         |
| CSV export              | Flat issue table, custom fields as extra columns, comments as repeated `Comment` columns                                                           | Spot checks and field review |
| XML site backup         | Everything, including attachments and history, as an import-oriented dump                                                                          | Attachment/history recovery  |

Facts that shape the design:

- `GET /rest/api/3/search` was **removed** and returns **410 Gone**. Use `/rest/api/3/search/jql` (`nextPageToken` paging, no `total`, tokens expire after 7 days). It returns **only issue IDs** unless `fields` is requested. Search is eventually consistent.
- `expand=changelog` on an issue caps at **40 entries**; the full history needs `/issue/{key}/changelog`.
- `renderedFields` returns Jira-rendered **HTML** for a field, which is a useful official renderer but not the source of truth.
- Cloud CSV exports are capped at **10,000 issues**; split by JQL.
- Attachment binaries are separate authenticated downloads (`/rest/api/3/attachment/content/{id}`), with no bulk download in the UI.
- Cloud rate limits return **429** with `Retry-After`; the importer must back off.
- Auth: Cloud basic `email:api_token` or OAuth 2.0; DC personal access token (PAT), OAuth or basic.

### 2.2 Confluence

| Source                   | What it gives                                                                                                             | Use it for                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| REST v1/v2 (Cloud)       | Content with `body.storage` (XHTML-based XML) or `body.atlas_doc_format` (ADF), versions, children, comments, attachments | Primary structured import                              |
| REST API (Server/DC)     | Same v1-style content model; PAT auth                                                                                     | Primary import on DC                                   |
| HTML space export        | One rendered HTML file per page plus attachment folders; page tree in `index.html`                                        | Simplest first import; loses history                   |
| XML space/site export    | `entities.xml` (storage-format bodies), `exportDescriptor.properties`, attachments                                        | Full fidelity on DC; **EOL on Cloud since 1 Dec 2026** |
| CSV space export (Cloud) | Everything visible, incl. attachments and comments                                                                        | Cloud alternative to XML                               |

Facts that shape the design:

- The **storage format** is XML-ish XHTML with `ac:` (Confluence elements: macros, images, links) and `ri:` (resource identifiers: `ri:attachment`, `ri:page`, `ri:user`) namespaces. It is the authoritative body representation.
- `body.view`/`export_view` are rendered HTML with macros expanded. The REST conversion endpoint `/contentbody/convert/{to}` can convert `storage` → `view`/`export_view` server-side.
- HTML export contains rendered pages, attachments and `index.html`, but **no history**, and blog posts/comments are missing or optional.
- XML export contains pages, versions, comments and attachments, but `entities.xml` is a Hibernate dump, not a stable public API.
- Auth: Cloud basic `email:api_token`; DC basic, OAuth or PAT.

### 2.3 Recommended strategy

Hybrid: use the **API** as the system of record for issues, pages, comments, versions, links and sprints; use the **backup or HTML export** for attachment binaries and for cross-checking history. Land raw payloads unchanged (staging) and normalise later, so a fixed mapping can be re-run without touching Atlassian again.

## 3. Target model

The importer writes these tables (`db/schema/*.ts`):

| Area       | Tables                                                                                                                                                                               | Notes                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| Identity   | `users`, `user_settings`, `memberships`                                                                                                                                              | Matched by email; no password or 2FA is imported (invitation-only sign-in). |
| Workspace  | `workspaces`                                                                                                                                                                         | Target workspace, chosen with `--workspace`.                                |
| Jira       | `projects`, `issues`, `issue_labels`, `issue_links`, `issue_watchers`, `issue_events`, `comments`, `comment_reactions`, `mentions`, `sprints`, `sprint_issue_history`, `attachments` | Types/status/priority map onto `db/schema/enums.ts`.                        |
| Confluence | `spaces`, `space_members`, `pages`, `page_versions`, `page_comments`, `page_issue_refs`, `attachments`                                                                               | Every imported page gets at least one version.                              |

Enums: `issue_type` (`epic, story, task, bug, subtask`), `issue_status` (`todo, in_progress, done`), `issue_priority` (`highest..lowest`), `link_type` (`blocks, relates, duplicates`), `sprint_state` (`planned, active, completed`), `space_access` (`none, view, edit, admin`).

## 4. Mapping

### 4.1 Users and memberships

Jira Cloud identifies users by **`accountId`** (email only when the token's scopes and profile visibility allow it); DC uses `userkey`/username; Confluence uses the same account IDs or user keys.

1. Match by lower-cased email against `users`.
2. Unmatched addresses are listed in the report. With `--create-users`, create a `users` row (name from the source, `system_role = user`) and a workspace membership; otherwise map to a `--fallback-user`.
3. Preserve history: never collapse deleted users into the importing operator. Create inactive placeholder users if the operator wants.

Mentions inside bodies (`ADF mention.attrs.id`, `ri:user`) are rewritten through the same map.

### 4.2 Jira → Agile

| Jira                                   | Agile                                     | Rules                                                                                                                                                                                                                                                            |
| -------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project (key, name, description, lead) | `projects`                                | Key sanitised to `^[A-Z][A-Z0-9]{1,9}$`; collision gets a numeric suffix; the old key is stored in `import_refs`.                                                                                                                                                |
| Issue (`id`, stable across moves)      | `issues`                                  | `import_refs` keeps key + id. `number` is allocated in source order (created asc); `projects.next_issue_number` ends past the highest.                                                                                                                           |
| `summary`                              | `title`                                   | Truncated to 255 with a warning.                                                                                                                                                                                                                                 |
| `description` (ADF/wiki)               | `description_json` + `description_text`   | Converted (§5) and validated with `descriptionJsonSchema`.                                                                                                                                                                                                       |
| Status `statusCategory`                | `status`                                  | `new → todo`, `indeterminate → in_progress`, `done → done`. Map by category, not by name.                                                                                                                                                                        |
| Priority                               | `priority`                                | `Highest/Blocker/Critical → highest`, `High/Major → high`, `Medium/Normal → medium`, `Low/Minor → low`, `Lowest/Trivial → lowest`, unknown → `medium` with a warning.                                                                                            |
| Issue type                             | `type`                                    | `Epic → epic`, `Story → story`, `Bug → bug`, `Task/Improvement → task`, `Sub-task → subtask`; everything else → `task` with a warning.                                                                                                                           |
| Assignee / reporter / creator          | `assignee_id` / `reporter_id`             | User map; a non-member assignee becomes null with a warning (the service validates membership).                                                                                                                                                                  |
| Labels                                 | `issue_labels` + `labels`                 | Created per project on demand.                                                                                                                                                                                                                                   |
| Sprint                                 | `sprints` + `issues.sprint_id`            | Board sprints via the Agile API: `active → active` (**at most one per project**), `closed → completed`, `future → planned`; dates and goal copied; `sprint_issue_history` gets one open row per issue.                                                           |
| Parent / epic link / subtask           | `issues.parent_id`                        | After the first pass. Invalid combinations (e.g. a subtask whose parent is a subtask) become top-level with a warning.                                                                                                                                           |
| Issue links                            | `issue_links`                             | `blocks` keeps direction (blocker → blocked); `is blocked by` swaps; `relates to` normalised to sorted UUIDs; `duplicates` keeps direction (dup → original); `clones/cloned by` → `relates`; both sides of a symmetric link are stored once. Self-links dropped. |
| Watchers                               | `issue_watchers`                          | Mapped users; the importer adds itself? No — only mapped watchers plus reporter/assignee (service rules).                                                                                                                                                        |
| Comments                               | `comments`                                | Body converted, `author_id` mapped, `created_at` preserved; replies flattened to one level (reply to the root) with a warning.                                                                                                                                   |
| Attachments                            | `attachments`                             | See §6.2. Comment attachments use `comment_id`; in v3 attachments are issue-level, so the importer heuristically re-links files named in the comment body only with `--link-comment-attachments`.                                                                |
| Worklogs / time tracking               | not imported                              | Reported as skipped; `estimate` can optionally come from story points.                                                                                                                                                                                           |
| Estimate                               | `estimate`                                | Prefer the story-points custom field; fall back to the time estimate in hours; cap 9999.9.                                                                                                                                                                       |
| Due date                               | `due_date`                                | Date-only, no timezone shift.                                                                                                                                                                                                                                    |
| `created`, `updated`, `resolutiondate` | `created_at`, `updated_at`, `resolved_at` | Direct inserts preserve created/updated on INSERT; `resolved_at` is trigger-controlled and cannot be preserved (documented loss).                                                                                                                                |

### 4.3 Confluence → Agile

| Confluence                           | Agile                                                      | Rules                                                                                                                                                                                                           |
| ------------------------------------ | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Space (key, name, description, icon) | `spaces`                                                   | Key sanitised to 1–10 chars; creator is the importing operator or a mapped admin.                                                                                                                               |
| Page tree                            | `pages.parent_id` + `rank`                                 | Ancestors give the parent; sibling order from the source tree, ranks generated ascending with `rankBetween`.                                                                                                    |
| Page body (`storage` or ADF)         | `page_versions.content_json`                               | Converted (§5); each source version becomes a `page_versions` row with its number, author, message and `created_at`; `pages.current_version_id` points at the latest; `pages.content_text` from `textFromJson`. |
| Page title                           | `pages.title` + version title                              | Kept; duplicates are allowed (ids differ).                                                                                                                                                                      |
| Page comments                        | `page_comments`                                            | Flattened to one level, authors and timestamps preserved, anchors dropped (reported).                                                                                                                           |
| Labels                               | not imported                                               | No page-label table; reported as skipped.                                                                                                                                                                       |
| Restrictions / permissions           | not imported                                               | All members see the space; reported. Archived spaces can be imported archived with `--archived`.                                                                                                                |
| Attachments                          | `attachments`                                              | `page_id` parent; `ri:attachment` references in bodies are rewritten to `/api/attachments/<id>/download`.                                                                                                       |
| Inline Jira macro / issue links      | `page_issue_refs`                                          | `KEY-42` links and `jira` macros become issue refs (TipTap `issue` nodes) after the issues exist; `syncIssueRefs` can rebuild them.                                                                             |
| Blog posts                           | not imported                                               | Out of scope; reported.                                                                                                                                                                                         |
| Page history beyond versions         | `page_versions` covers content; audit metadata is dropped. |

### 4.4 Field summary

| Status               | Count                                                                                                                                                          |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Imported             | projects, issues, comments, labels, links, watchers, sprints, attachments, spaces, pages, versions, page comments, users/memberships                           |
| Reported and dropped | worklogs, time tracking, custom fields, screens, workflows, permission schemes, page restrictions, page labels, blog posts, saved filters, dashboards, avatars |

## 5. Converting rich text

There are three source representations: **ADF** (Jira Cloud, Confluence Cloud `atlas_doc_format`), **Confluence storage XHTML**, and **Jira wiki markup** (Jira DC).

Strategy: convert each source to a sanitised HTML intermediate, then run one shared **HTML → TipTap** converter. No official standalone ADF→HTML converter exists; official options are Jira's server-side `renderedFields`, `@atlaskit/renderer` (React) or `adf-builder-java`. A small hand-written ADF visitor over `@atlaskit/adf-utils` (or a community library such as `adflux`/`adf-md` as a reference) keeps unknown nodes visible in the report instead of silently dropping them.

### 5.1 ADF → HTML

| ADF node                                              | HTML                                                                       | Our TipTap node                            |
| ----------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------ |
| `paragraph`, `heading(level)`, `blockquote`, `rule`   | `p`, `h1..h6`, `blockquote`, `hr`                                          | same                                       |
| `text` + marks `strong/em/code/strike/underline/link` | `strong/em/code/s/strike/…/a[href]`                                        | same marks                                 |
| `hardBreak`                                           | `br`                                                                       | `hardBreak`                                |
| `bulletList`/`orderedList`/`listItem`                 | `ul/ol/li`                                                                 | same                                       |
| `codeBlock(language)`                                 | `pre><code`                                                                | `codeBlock`                                |
| `table/tableRow/tableHeader/tableCell`                | `table`                                                                    | same                                       |
| `panel(panelType)`                                    | `blockquote` + a bold type label                                           | `blockquote`                               |
| `mediaSingle/media`                                   | `img` placeholder, resolved to an attachment after upload                  | `image`                                    |
| `mention`                                             | `@display name` (mapped user → plain text; our schema has no mention mark) | `text`                                     |
| `emoji`, `status`, `date`                             | the display text                                                           | `text`                                     |
| `inlineCard(url)`                                     | `a[href]`                                                                  | `link` mark                                |
| `taskList/taskItem`                                   | `ul` with `[x]`/`[ ]` prefix                                               | `taskList` (wiki) or `bulletList` (issues) |
| `expand(title)`                                       | `blockquote` with the title                                                | `blockquote`                               |
| `hardBreak`, unknown nodes                            | text of children + warning                                                 |                                            |

### 5.2 Confluence storage → HTML

| Storage                                                                         | HTML                                                   | Notes                                                          |
| ------------------------------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------- |
| ordinary XHTML (`p`, `h2`, `ul`, `table`, `strong`, …)                          | unchanged                                              | Sanitised.                                                     |
| `ac:image` + `ri:attachment ri:filename`                                        | `img` placeholder → attachment                         | Map filename → attachment ID per page.                         |
| `ac:link` + `ri:page ri:content-title`                                          | `a href="/w/<ws>/wiki/<space>/<pageId>"` or plain text | Pages resolve after import; unresolved becomes text + warning. |
| `ac:link` + `ri:user`                                                           | `@name`                                                |                                                                |
| `ac:structured-macro ac:name="code"`                                            | `pre><code` with `ac:parameter language`               |                                                                |
| `info                                                                           | note                                                   | tip                                                            | warning | panel` | `blockquote` with a label |     |
| `expand`                                                                        | `blockquote` + title                                   |                                                                |
| `ac:task-list`                                                                  | `ul` `[x]`/`[ ]`                                       |                                                                |
| `toc`, `children`, `include`, `excerpt-include`, `anchor`, other dynamic macros | a paragraph with `[macro: name]` + warning             | Never silently dropped.                                        |
| `ac:emoticon`                                                                   | the emoticon text                                      |                                                                |

### 5.3 HTML → TipTap

One converter must produce documents that pass `descriptionJsonSchema` in `lib/issues/description.ts`:

- Root `{ type: "doc", content: [...] }`.
- Allowed nodes: `paragraph, text, hardBreak, heading, horizontalRule, blockquote, codeBlock, bulletList, orderedList, listItem, taskList, taskItem, image, table, tableRow, tableHeader, tableCell`.
- Allowed marks: `bold, italic, code, strike, underline, link`.
- Limits: depth 20, 4000 nodes, 20 000 text characters, 400 000 JSON characters.
- Links must be `http(s)://`, `mailto:`, `tel:`, `/` or `#`; images must be `/api/attachments/<uuid>/download`.
- Oversized content is truncated at a block boundary and recorded, not failed.

### 5.4 Sanitising

Source HTML is untrusted. The converter parses it, drops `script/style/iframe/object/embed`, event-handler attributes and `javascript:` URLs, keeps the text of unknown tags, and emits only the allow-list above. `lib/wiki/sanitize-html.ts` is the reference for the tag/attribute policy.

## 6. Pipeline

```
node cli.js import --source jira|confluence --input <file-or-url> --workspace <slug> [...]
```

Stages:

1. **Extract** raw source objects (API pages, CSV rows, export files) into a local staging directory (`import-cache/<run>/`), keyed by source id. Never transform in flight; re-runs reuse the cache.
2. **Map users** (§4.1).
3. **Plan**: resolve external ids through `import_refs`, detect conflicts, print counts. `--dry-run` stops here.
4. **Write** in dependency order, one transaction per top-level item (issue, page) so one bad row cannot poison the run: projects/spaces → issues/pages → comments/links/watchers/versions → attachments → issue refs.
5. **Report**: `import-report-<timestamp>.json` with `{ created, skipped, failed, warnings }`; exit non-zero if anything failed.

Operational rules: honour `Retry-After` with exponential backoff and jitter; checkpoint paging tokens; cap concurrency per source; never log credentials or full payloads; redact like `cli.js` does.

### 6.1 Idempotency

A new table maps each source object to its target row:

```sql
create table import_refs (
  source text not null,          -- 'jira' | 'confluence'
  external_id text not null,     -- issue id, comment id, page id, attachment id
  entity_type text not null,     -- 'user' | 'project' | 'issue' | 'comment' | 'page' | 'attachment' | 'sprint'
  entity_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (source, external_id)
);
```

Every write checks it first; `--update` re-applies changed fields instead of skipping. Source `created/updated` plus a payload checksum decide whether a re-apply is needed.

### 6.2 Attachments

- Enumerate from the issue/page (`fields.attachment[]`, `child/attachment`), never from body text.
- Download with the source credentials; support `Range`/resume; verify size and sha256.
- Validate with the upload rules (`lib/attachments/limits.ts`: 25 MB, blocked extensions, sniffed executables).
- Write to RustFS with a new server-side `putObject` helper next to `headObject`/`deleteObject` in `lib/storage/s3.ts` (today there is no server-side PUT; uploads go through presigned URLs).
- Insert the row as `ready` with the sniffed MIME type and real size; write an `attachment_added` event for issue attachments.
- Rewrite inline references to `/api/attachments/<id>/download` (the only image source the validator accepts).
- Duplicate filenames: keep all versions, suffix names in the attachment list, and map references to the version referenced by the page/issue version.

### 6.3 Timestamps and authorship

- `created_at` can be preserved with direct inserts (services always use `now()`).
- `updated_at` is preserved on INSERT but any later UPDATE resets it (`set_updated_at()` trigger). Import the final state in one insert.
- `resolved_at` is trigger-controlled (`issues_set_resolved_at`) and cannot be preserved.
- `reporter_id`, comment authors and version authors can be preserved with direct inserts; the services always use the caller.

The importer uses services where they add value (numbering, ranks, events, sprint history) and direct SQL where history must be preserved, deciding per entity in §4.

## 7. Invariants the importer must respect

From the database (`db/migrations`):

- `issues_project_number_uq` and the `projects.next_issue_number` counter: allocate numbers in source order, then set the counter past the highest.
- One active sprint per project (`sprints_one_active_per_project_idx`).
- `sprint_issue_history_open_idx`: one open history row per sprint+issue.
- `issue_links_relates_canonical_check` / `issue_links_no_self_check`: sort `relates` ids, drop self-links.
- Reply depth (comments and page comments): flatten to one level.
- Parent rules (`issues_validate_parent`): epics have no parent, subtasks need a `story|task|bug` parent, other children need an epic parent.
- Page parent must be in the same space; the `pages.current_version_id` FK is deferrable, so a page and its first version fit in one transaction.
- Do not write `search_vector` (generated) or `issue_events.id` (identity column).

Application rules: last-owner protection, link canonicalisation/dedup, attachment single-parent rule, assignee must be a workspace member.

## 8. Security

- Credentials (API tokens) come from environment variables, are never logged, and are redacted by pino as in `cli.js`.
- Only the configured base URL is contacted; no URL from an export is fetched (prevents SSRF).
- Source HTML is sanitised (§5.4) and the converted JSON is validated before insert.
- Attachment checks reuse `lib/attachments/limits.ts`.
- The command runs on the server like `create-workspace`, never over HTTP.

## 9. Testing

- Unit: ADF→HTML and storage→HTML fixtures for every construct in §5, sanitising of malicious input, truncation at limits.
- Integration (Vitest + real Postgres): import a synthetic export twice into `app_test` and assert counts, idempotency, preserved authors/timestamps, attachment rows, the report, and constraints (one active sprint, canonical links, reply depth).
- End to end: import a tiny synthetic export into the demo stack, then browse the imported project and space (board, issue, wiki page with history).
- Fixtures are synthetic; no customer data.

## 10. Phases

1. **Jira CSV + Confluence HTML export** (no auth): issues, comments, pages, attachments. Lowest risk, proves conversion and mapping.
2. **Confluence XML/API import**: page versions, comments, storage-format macros.
3. **Jira REST import**: ADF descriptions, changelog, links, watchers, sprints, attachment binaries.
4. **Full site import**: users, multiple projects/spaces, cross-project links, incremental re-runs.

## 11. Open questions

- Jira Cloud or Data Center, and Confluence Cloud or Data Center? The API and export formats differ (§2).
- Should unmatched users become invites, placeholder users, or be folded into `--fallback-user`?
- Should the original Jira key be kept as an alias so old links (`PROJ-123`) still resolve? A `KEY-42` chip in wiki text already parses project key + number, so an alias table would need to feed `issueRefsFromJson`.
- Which custom fields map onto our fixed fields, and which go into the description as a table?
- Do we import permissions (page restrictions, issue security) as space member rows or deliberately flatten them into workspace-wide access? Flattening is the current proposal and must be stated in the import report.
