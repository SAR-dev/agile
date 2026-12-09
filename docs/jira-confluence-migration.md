# Migrating from Jira and Confluence

Status: phase plan with a design reference. Implemented so far on `feat/jira-migration`: Phase 0 (decisions, demo-data generator, mock Atlassian server), Phase 1 (`import_refs`, CLI, dry-run planner), Phase 2 (ADF, Confluence storage and Jira wiki markup converters with fuzz and golden tests) the offline half of Phase 3 (Jira CSV import and Confluence HTML export import with idempotent writes), and Phase 4's Confluence REST client and reader (versions, comments, attachments; CLI `--base-url`). Jira REST import and the verification/rehearsal phases are not implemented. Audience: maintainers and operators preparing a self-hosted instance.

This document describes how to import an existing Jira project and Confluence space into one Agile workspace. It starts with the phase-by-phase plan and the demo-data test strategy (sections 9 to 11), and keeps the design reference the plan depends on: source formats, the mapping onto our schema, rich-text conversion, the import pipeline and the invariants an importer must respect (sections 2 to 8).

It describes a one-off, offline importer run from the CLI. It is not a live integration, so the "third-party integrations" non-goal in `docs/decisions.md` still holds.

## Plan at a glance

| Phase | Theme                                               | Size | Demo-data tiers used          | Merge gate (summary)                                                         |
| ----- | --------------------------------------------------- | ---- | ----------------------------- | ---------------------------------------------------------------------------- |
| 0     | Decisions, spikes, fixture and mock foundation      | S    | T0, T1 (skeleton)             | Decision log signed off; fixtures validate against Atlassian's API schemas   |
| 1     | Importer foundations (schema, CLI, staging, report) | M    | T0, T1-small                  | Dry-run on demo data writes nothing; `import_refs` migration reviewed        |
| 2     | Rich-text converters (ADF, storage, wiki → TipTap)  | M    | T0 (+ fuzz)                   | Every converter output passes `descriptionJsonSchema`; no script survives    |
| 3     | Offline import: Confluence HTML export, Jira CSV    | M    | T1-small/medium               | Import twice = zero diff; imported demo data browsable in e2e                |
| 4     | Confluence via REST (versions, comments, files)     | M    | T1, T2                        | Version history and attachments reconcile with the manifest                  |
| 5     | Jira via REST (issues, ADF, comments, links, files) | L    | T1, T2                        | Issues reconcile; resume-after-crash equals uninterrupted run                |
| 6     | Jira sprints, history, large-project policy         | M    | T1-medium/large, T2           | Closed-sprint reports match the manifest; the 500-issue question is resolved |
| 7     | Full site: users, many projects/spaces, incremental | M    | T1-large, T2, T3              | Cross-project links resolve; `--update` applies only source changes          |
| 8     | Rehearsal, cutover and rollback                     | M    | T3 + a production-shaped copy | Two clean rehearsals; sign-off on the verification report                    |

Phases 1 and 2 can run in parallel after Phase 0. Phase 3 is deliberately the first end-to-end slice: it needs no Atlassian credentials, so the whole pipeline (convert → write → verify → browse) is proven on demo data before any network code exists.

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

| Source                   | What it gives                                                                                                                                            | Use it for                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| REST v1/v2 (Cloud)       | Content with `body.storage` (XHTML-based XML) or `body.atlas_doc_format` (ADF), versions, children, comments, attachments                                | Primary structured import                                                                            |
| REST API (Server/DC)     | Same v1-style content model; PAT auth                                                                                                                    | Primary import on DC                                                                                 |
| HTML space export        | One rendered HTML file per page plus attachment folders; page tree in `index.html`                                                                       | Simplest first import; loses history                                                                 |
| XML space/site export    | `entities.xml` (storage-format bodies), `exportDescriptor.properties`, attachments                                                                       | Full fidelity on DC; **on Cloud it still works but Atlassian has not supported it since 1 Dec 2026** |
| CSV space export (Cloud) | Atlassian's recommended Cloud export now that XML is unsupported; what it contains (page bodies, history, attachments) is confirmed in the Phase 0 spike | Cloud alternative to XML                                                                             |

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
| Watchers                               | `issue_watchers`                          | Mapped watchers plus reporter and assignee (service rules); the importing operator is not added.                                                                                                                                                                 |
| Comments                               | `comments`                                | Body converted, `author_id` mapped, `created_at` preserved; replies flattened to one level (reply to the root) with a warning.                                                                                                                                   |
| Attachments                            | `attachments`                             | See §6.2. Comment attachments use `comment_id`; in v3 attachments are issue-level, so the importer heuristically re-links files named in the comment body only with `--link-comment-attachments`.                                                                |
| Worklogs / time tracking               | not imported                              | Reported as skipped; `estimate` can optionally come from story points.                                                                                                                                                                                           |
| Estimate                               | `estimate`                                | Prefer the story-points custom field; fall back to the time estimate in hours; cap 9999.9.                                                                                                                                                                       |
| Due date                               | `due_date`                                | Date-only, no timezone shift.                                                                                                                                                                                                                                    |
| `created`, `updated`, `resolutiondate` | `created_at`, `updated_at`, `resolved_at` | Direct inserts preserve created/updated on INSERT; `resolved_at` is trigger-controlled and cannot be preserved (documented loss).                                                                                                                                |

### 4.3 Confluence → Agile

| Confluence                           | Agile                         | Rules                                                                                                                                                                                                           |
| ------------------------------------ | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Space (key, name, description, icon) | `spaces`                      | Key sanitised to 1–10 chars; creator is the importing operator or a mapped admin.                                                                                                                               |
| Page tree                            | `pages.parent_id` + `rank`    | Ancestors give the parent; sibling order from the source tree, ranks generated ascending with `rankBetween`.                                                                                                    |
| Page body (`storage` or ADF)         | `page_versions.content_json`  | Converted (§5); each source version becomes a `page_versions` row with its number, author, message and `created_at`; `pages.current_version_id` points at the latest; `pages.content_text` from `textFromJson`. |
| Page title                           | `pages.title` + version title | Kept; duplicates are allowed (ids differ).                                                                                                                                                                      |
| Page comments                        | `page_comments`               | Flattened to one level, authors and timestamps preserved, anchors dropped (reported).                                                                                                                           |
| Labels                               | not imported                  | No page-label table; reported as skipped.                                                                                                                                                                       |
| Restrictions / permissions           | not imported                  | All members see the space; reported. Archived spaces can be imported archived with `--archived`.                                                                                                                |
| Attachments                          | `attachments`                 | `page_id` parent; `ri:attachment` references in bodies are rewritten to `/api/attachments/<id>/download`.                                                                                                       |
| Inline Jira macro / issue links      | `page_issue_refs`             | `KEY-42` links and `jira` macros become issue refs (TipTap `issue` nodes) after the issues exist; `syncIssueRefs` can rebuild them.                                                                             |
| Blog posts                           | not imported                  | Out of scope; reported.                                                                                                                                                                                         |
| Page history beyond versions         | not imported                  | `page_versions` covers content; audit metadata is dropped.                                                                                                                                                      |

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
| `info`, `note`, `tip`, `warning` and `panel` macros                             | `blockquote` with a bold type label                    |                                                                |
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
  workspace_id uuid not null references workspaces(id) on delete cascade,
  source text not null,          -- 'jira' | 'confluence'
  external_id text not null,     -- issue id, comment id, page id, attachment id
  entity_type text not null,     -- 'user' | 'project' | 'issue' | 'comment' | 'page' | 'attachment' | 'sprint'
  entity_id uuid not null,
  created_at timestamptz not null default now(),
  unique (workspace_id, source, external_id)
);
```

Scoping by workspace lets a rehearsal import the same source into a scratch workspace and then into the final one. Every write checks it first; `--update` re-applies changed fields instead of skipping. Source `created/updated` plus a payload checksum decide whether a re-apply is needed.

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

### 6.4 Packaging

`cli.js` is plain JavaScript copied into the Docker image next to `migrate.js` and `worker.js`, while the importer shares TypeScript with the app (schema, `descriptionJsonSchema`, services). The importer is therefore bundled into a single `import.js` during the image build, and `cli.js import` loads it. A CI job runs the built image's `import --dry-run` against the mock server (see section 9.5). Decision D6 in section 11.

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

Product limits and history (from `docs/decisions.md` and the schema):

- A project is supported up to **500 active issues**, and board, backlog, issues and epics views load at most 50 issues with no pagination UI. A large Jira project cannot simply be imported and used; see decision D5.
- `issue_events.actor_id` is `NOT NULL` with `ON DELETE RESTRICT`, so every imported event, including those from deleted Jira users, needs a real or placeholder user.
- `resolved_at` is set by the `issues_resolved_at` trigger to `now()` on insert or update when the status is done. It cannot be preserved. Velocity and burndown read `sprint_issue_history` and status events, which can be preserved with their original timestamps.
- Archiving an issue is a soft delete and hides it from boards, lists and search, so it is not a way to keep "old" Jira issues visible while staying under the limit.

## 8. Security

- Credentials (API tokens) come from environment variables, are never logged, and are redacted by pino as in `cli.js`.
- Only the configured base URL is contacted; no URL from an export is fetched (prevents SSRF).
- Source HTML is sanitised (§5.4) and the converted JSON is validated before insert.
- Attachment checks reuse `lib/attachments/limits.ts`.
- The command runs on the server like `create-workspace`, never over HTTP.

## 9. Demo data and automated testing

The importer is only trustworthy if every claim in §4–§7 is checked by a test that runs on every merge. That needs realistic Jira and Confluence data that is safe to commit, deterministic, and shaped like the real thing. No customer data is ever used.

### 9.1 Four tiers of demo data

| Tier | What it is                                                                                                                                           | Where it lives                                                                          | Runs                                                | Catches                                                   |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------- |
| T0   | **Micro fixtures**: one construct per file (an ADF `panel`, a `ac:structured-macro`, a 12k-char description) with a hand-written `*.expected.json`   | `tests/import/fixtures/micro/`                                                          | Every `pnpm test`                                   | Converter and mapper regressions, one construct at a time |
| T1   | **"Demo Corp" dataset**: a coherent, generated Jira project and Confluence space in source-native shapes, plus a `manifest.json` of expected results | generator in `scripts/import-fixtures/`; output in `tests/import/fixtures/demo/<size>/` | Every merge (small, medium)                         | Mapping, idempotency, constraints, reconciliation         |
| T2   | **Mock Atlassian server** serving T1 over the real REST paths, with fault injection                                                                  | `tests/import/mock-atlassian/`                                                          | Every merge                                         | Paging, auth, retries, resume, attachment download, SSRF  |
| T3   | **Live demo sites**: a throwaway Atlassian Cloud site seeded from T1 by script                                                                       | `scripts/import-fixtures/seed-atlassian.ts`                                             | Nightly and before releases (opt-in, needs secrets) | Drift between the mock and the real APIs                  |

**T1 generator.** `pnpm import:fixtures --size small|medium|large --seed 42` is deterministic: a seeded PRNG, fixed "now", no network. Output formats, all derived from one in-memory model so they cannot disagree:

- Jira Cloud REST v3 response pages: `search/jql` pages with `nextPageToken`, issues with ADF bodies, comments, links, watchers, attachment metadata, `/issue/{key}/changelog`, and the Agile API (`/rest/agile/1.0` boards, sprints, sprint issues).
- A Jira CSV export (including repeated `Comment` columns).
- Confluence REST content: `body.storage` and `body.atlas_doc_format`, versions, children, comments, attachments.
- A Confluence HTML space export directory (`index.html`, rendered pages, attachment folders).
- Attachment binaries, generated at run time from seeded bytes (tiny PNG, text, PDF, a blocked `.exe`, a file just over 25 MB) so the repository stays small.
- `manifest.json`: expected counts per entity, expected field values for a sample of items, expected warnings and drops. This is the oracle.

| Size   | Jira                                            | Confluence           | Committed?            | Used by                      |
| ------ | ----------------------------------------------- | -------------------- | --------------------- | ---------------------------- |
| small  | 1 project, ~25 issues                           | 1 space, ~8 pages    | Yes (golden)          | Unit, integration, e2e smoke |
| medium | 2 projects, ~300 issues                         | 2 spaces, ~80 pages  | No, generated in CI   | Integration, e2e             |
| large  | 3 projects, ~2,500 issues, one with >500 active | 3 spaces, ~400 pages | No, generated nightly | Limits, performance          |

Committing `small` means a generator change shows up as a reviewable diff. A test regenerates it and fails on any byte difference, which also proves determinism.

**Trap catalogue.** Every size includes the cases that break importers. Each trap has a manifest entry stating the expected outcome:

- People: user without a visible email, deleted user, two accounts differing only in email case, assignee who is not a member.
- Issues: moved between projects (key changed), subtask under a subtask, epic with a parent, self-link, the same link stored from both sides, title over 255 characters, unknown priority ("Blocker"), custom issue type ("Incident"), story-points custom field, due date at a timezone boundary, emoji / RTL / CJK text, 40+ changelog entries.
- Sprints: two sprints marked active, a closed sprint with unfinished issues, an issue that moved sprint twice.
- Comments: a reply to a reply, a comment whose attachment is named only in its body.
- Rich text: unknown ADF node, unknown Confluence macro, `ri:page` pointing at a missing page, `ri:attachment` with no file, a 5,000-node table, 400k-character body.
- Hostile input: `<script>`, `onerror=`, `javascript:` and `data:` links in titles, descriptions, comments, page bodies and attachment names; an export entry that points at an internal URL; path-traversal names in the HTML export.
- Pages: orphan parent, three same-titled siblings, a page with 25 versions, a version whose author left.
- Files: the same filename uploaded three times, a zero-byte file, a file whose MIME type does not match its extension.
- Transport: `Retry-After`, 5xx flakes, expired page token, a truncated download.

**T2 mock server.** A small Node `http` server (no new dependency) that reads a T1 directory and answers the exact paths and shapes the importer calls. The importer is pointed at it with `--base-url`. Fault injection is declared per test (`mock.failNext("GET", /search\/jql/, 429, { retryAfter: 1 })`): 429 with `Retry-After`, intermittent 5xx, 401/403, a 410 on the removed `/rest/api/3/search`, page-token expiry, an issue missing from the first page (eventual consistency), slow responses, and a download cut off mid-stream. The server logs every request so tests can assert which hosts were and were not contacted.

**Keeping the mock honest.** A mock only proves the importer matches the mock. Two safeguards:

1. _Contract tests._ Fixture payloads are validated against Zod schemas derived from Atlassian's published OpenAPI descriptions for Jira Cloud and Confluence Cloud (confirm the current download locations in Phase 0). A fixture that stops matching the published shape fails CI.
2. _T3 live runs._ The same assertions run against a real site, so any divergence between the mock and reality is found within a day rather than at cutover.

**T3 live sites.** `seed-atlassian.ts` creates a project, issues (ADF bodies are accepted directly by REST v3), sprints, a space, pages (storage format) and attachments from T1, and `teardown-atlassian.ts` removes them. Credentials come from CI secrets (`ATLASSIAN_DEMO_BASE_URL`, `ATLASSIAN_DEMO_EMAIL`, `ATLASSIAN_DEMO_TOKEN`) and are never printed. The site must be dedicated to testing. Check the current free-plan limits, terms and API rate limits before relying on it. Live sites assign `created` timestamps themselves, so T3 verifies shape and contract but not timestamp or history preservation; those are verified in T1/T2. Data Center is in scope (decision D1), so also add an evaluation instance in Docker as a fourth source and check its licence terms first.

### 9.2 Test layers

| Layer                  | Tool                                                         | Location                                  | What it asserts                                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Converter golden tests | Vitest                                                       | `tests/import/convert/*.test.ts`          | Each T0 input produces exactly its `expected.json`; every output passes `descriptionJsonSchema`; unknown constructs appear in the warnings.                                      |
| Property / fuzz        | Vitest (seeded generator, no new dependency unless approved) | `tests/import/convert/fuzz.test.ts`       | For thousands of random ADF, storage and HTML trees: never throws, output always valid, no `script`/handler/`javascript:` survives, converting the output again changes nothing. |
| Mapper unit tests      | Vitest                                                       | `tests/import/map/*.test.ts`              | Status, priority and type tables; link direction and canonical ordering; key sanitising and collision suffixes; rank generation; mention rewriting; estimate rules.              |
| Integration            | Vitest + real Postgres (`app_test`)                          | `tests/import/pipeline/*.test.ts`         | See 9.3.                                                                                                                                                                         |
| Mock-server tests      | Vitest + T2                                                  | `tests/import/pipeline/http.test.ts`      | Paging, backoff on 429, token-expiry restart, resumable downloads, auth failure messages, no requests outside `--base-url`.                                                      |
| Security               | Vitest                                                       | `tests/import/security/*.test.ts`         | SSRF, credential redaction in logs, zip-slip, zip bombs, XML external entities, oversized and mismatched files.                                                                  |
| End to end             | Playwright                                                   | `e2e/import-demo.spec.ts` (tag `@import`) | A person can browse everything that was imported (9.4).                                                                                                                          |
| Packaging              | CI job                                                       | `.github/workflows/ci.yml`                | The built Docker image runs `node cli.js import --dry-run` against the mock.                                                                                                     |

New test tables must be added to the reset lists: `tests/factories/test-db.ts` truncates a fixed table list, and `import_refs` (which has no foreign key to the polymorphic `entity_id`) would otherwise survive between tests.

### 9.3 Integration assertions (the contract every phase must keep green)

Run against `tests/import/fixtures/demo/small` into a fresh workspace in `app_test`:

1. **Reconciliation.** Row counts per entity equal `manifest.json`; sampled items match field by field (title, status, priority, type, assignee, reporter, estimate, due date, `created_at`, `updated_at`).
2. **Idempotency.** A second run creates zero rows and changes zero rows. The test compares a hash of all imported tables before and after.
3. **Dry run.** `--dry-run` leaves every table and the object store untouched (row counts, plus zero `putObject` calls) and prints the same counts as the real run.
4. **Crash and resume.** A fault hook throws at the Nth write for several values of N, the run is restarted, and the final database hash equals that of an uninterrupted run.
5. **Constraints.** At most one active sprint per project; `relates` links stored once, sorted, with no self-links; replies one level deep; parent rules hold (`issues_validate_parent`); `projects.next_issue_number` is past the highest imported number.
6. **Authorship and time.** Reporters, comment authors and version authors are preserved; `created_at`/`updated_at` are preserved; `resolved_at` is the documented loss and the report says so.
7. **Attachments.** Each file is `ready`, with the sniffed MIME type, real size and matching sha256; blocked and oversized files are in the report as failures and nothing was uploaded for them.
8. **Report.** `import-report-<timestamp>.json` lists every warning and drop in the manifest and nothing else; exit code is non-zero if any item failed.
9. **Tenant scope.** Nothing was written outside the target workspace; a user of another workspace cannot read any imported row (reuses `tests/factories/cross-tenant.ts`).
10. **Search.** Imported issues and pages are findable by text, and `search_vector` is populated without the importer writing it.

### 9.4 End-to-end tests on imported demo data

A new script `pnpm import:demo` generates `medium`, starts the mock server, imports into a dedicated workspace `import-demo`, and runs `--verify`. Playwright global setup calls it once. The existing `demo` workspace and its specs are untouched (the e2e helpers assume `demo`), and the existing database guard in `e2e/db-guard.ts` applies to this setup too.

`e2e/import-demo.spec.ts` covers, each checked against `manifest.json` rather than hard-coded numbers:

- The imported board, backlog and issues list show the expected counts and order; backlog order follows the source ranking.
- An imported issue shows its converted description (headings, lists, table, code), its imported images load through `/api/attachments/<id>/download`, comments show the right authors and dates, links and the blocked badge appear, and the old Jira key is shown or resolvable (decision D3).
- A closed sprint's report and burndown match the manifest's committed/completed points.
- The imported wiki tree matches the source tree; a page with 25 versions shows 25 in history and diffs two of them; page comments and issue chips work; chips resolve to imported issues.
- Search finds an imported issue and an imported page by body text.
- A placeholder (deactivated) user appears as an author but cannot sign in and does not appear in assignee or mention pickers.
- **Hostile content is inert:** pages and issues carrying the XSS payloads render as text, and the test fails on any `dialog` event or console error.
- A member of another workspace gets "Page not found" for every imported URL.
- Performance: the board and issues list for the largest imported project meet the budget in `e2e/load.spec.ts`.

### 9.5 Commands and CI

```bash
pnpm import:fixtures --size medium --seed 42   # generate T1 into tests/import/fixtures/demo/medium
pnpm import:mock --fixtures <dir> --port 4010  # run the T2 mock Atlassian server
pnpm import:demo                               # generate, mock, import into 'import-demo', verify
pnpm test tests/import                         # T0 + T1-small + T2 (Vitest)
pnpm e2e --grep @import                        # browse the imported data (Playwright)
node cli.js import --verify --workspace import-demo   # reconcile a finished import against its manifest
```

| Where                      | What runs                                                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml` → `verify`        | T0, T1-small and T2 tests, including fuzz with a fixed seed and the determinism check                                                             |
| `ci.yml` → `e2e`           | `pnpm import:demo` (medium) before Playwright, then `@import` specs                                                                               |
| `ci.yml` → `import-image`  | Build the Docker image and run the packaging test                                                                                                 |
| `import-nightly.yml` (new) | T1-large (limits and performance), fuzz with a random seed, T3 live run when secrets exist; uploads the report, manifest diff and logs on failure |

The importer phases below are merged only when the checks named in each phase's gate are required status checks. A failing nightly run opens an issue; it does not block merges but must be green before Phase 8.

### 9.6 What "verified" means for a real migration

The same reconciliation runs against production-shaped data during rehearsals (Phase 8). A migration is accepted when all hold:

- Counts per entity equal the source counts minus the documented drops, with the difference itemised in the report.
- Zero failed items; every warning reviewed and either fixed or accepted by name.
- 100% of attachments verified by size and sha256; every inline image resolves.
- A sample of at least 5% of issues and pages (and every item flagged by a warning) compared side by side with the source by a person.
- Every closed sprint report matches the source's own report within the documented rounding.

## 10. Phases

Conventions for every phase:

- Each phase is one or more small pull requests with conventional commits (`feat(import): ...`) and the usual `biome ci`, `tsc` and `vitest` checks.
- Schema changes are generated with `drizzle-kit`, reviewed by a human and never edited after they have been applied (project rule 7).
- Adding a dependency, deleting data and changing schema design need approval first (project rule 9). Expected candidates are an XML parser, a zip reader and an HTML parser; each needs a short justification and a check that DTDs and external entities are disabled.
- `docs/` is updated in the same change as the code: `env.md` (Atlassian variables), `runbook.md` (the migration procedure), `architecture.md` and `user-guide.md` (what an owner sees after an import).
- Each phase ends with its exit criteria met, and the manifest updated if the demo dataset grew.

### Phase 0. Decisions, spikes and the fixture foundation

**Goal.** Settle the questions that change the design, and put the demo-data machinery in place so every later phase starts with tests.

**Build**

- Decision log (section 11) filled in and agreed, especially D1 (Cloud or Data Center) and D5 (large projects).
- Spike A: export a real small Confluence space as CSV and as HTML from a test site, and record exactly what CSV contains (page bodies, versions, comments, attachments). Atlassian recommends CSV on Cloud now that XML export is unsupported, so §2.2 must state what it really holds.
- Spike B: confirm the current download location and coverage of Atlassian's OpenAPI descriptions, and derive the Zod contract schemas from them.
- Spike C: confirm how `resolved_at` and `issue_events.actor_id` (not null, restrict) constrain history import (section 7), and whether a session-scoped trigger bypass is acceptable or the loss is accepted.
- Generator skeleton producing `small` with a first `manifest.json`; mock server skeleton answering two endpoints; `tests/import/` layout and Vitest wiring.

**Automated tests.** Fixtures validate against the contract schemas; the generator is deterministic (regenerate and diff); the mock serves a fixture page that passes its schema.

**Exit criteria.** Decisions recorded in this document; spikes A–C written up; `pnpm import:fixtures --size small` and `pnpm import:mock` run in CI.

### Phase 1. Importer foundations

**Goal.** A CLI command that can plan an import, write nothing, and report, with all the plumbing later phases reuse.

**Build**

- Migration for `import_refs` (section 6.1) with an index on `entity_id`, plus `import_runs` (id, source, started/finished, counts) if per-run reporting needs it. Reviewed by a human before it is applied anywhere but local dev.
- `lib/import/` core: staging cache, run id, user mapping (section 4.1), report writer, `--dry-run` planner, per-item transactions, backoff helper, redacting logger.
- A server-side `putObject` helper in `lib/storage/s3.ts` (today only presigned PUT, `headObject` and `deleteObject` exist).
- Packaging decision (D6): `cli.js` is plain JavaScript copied into the Docker image, while the importer shares TypeScript with the app. Bundle the importer to a single `import.js` at image build time and copy it next to `cli.js`, and register `import` as a `cli.js` command that loads it. Add the `import-image` CI job.
- Update `tests/factories/test-db.ts` to reset the new tables.

**Automated tests.** User-mapping unit tests (case-insensitive email, placeholder users, fallback user); integration test that a dry run on `small` writes nothing; `import_refs` uniqueness; the packaging test.

**Exit criteria.** Dry run on demo data prints a plan matching the manifest counts; image test green; migration reviewed.

### Phase 2. Rich-text converters

**Goal.** Pure functions that turn any supported source body into valid, safe TipTap JSON, with nothing silently dropped.

**Build**

- ADF → HTML visitor (section 5.1), Confluence storage → HTML (5.2), Jira wiki markup → HTML (Data Center is in scope, D1), shared HTML → TipTap (5.3), and the sanitiser (5.4, reusing the policy in `lib/wiki/sanitize-html.ts`).
- Warning model: each warning has a code, source location and the original construct, so the report is actionable.
- Truncation at a block boundary with a recorded warning when a document exceeds the limits.
- Mention rewriting through the user map; placeholders for images and page links resolved later.

**Automated tests.** A T0 file for every row in the tables of §5.1 and §5.2, golden outputs, the fuzz suite, a corpus of the XSS payloads, limit-boundary tests (depth 20, 4,000 nodes, 20,000 text characters, 400,000 JSON characters), and a round-trip check that stored output re-renders in the TipTap editor test harness without changes.

**Exit criteria.** Every output validates with `descriptionJsonSchema`; fuzz run of at least 10,000 documents has no failure; every unknown construct is present in the warnings.

### Phase 3. Offline import: Confluence HTML export and Jira CSV

**Goal.** The first complete vertical slice, with no credentials and no network: input files in, browsable data out.

**Build**

- Confluence HTML export reader: page tree from `index.html`, rendered bodies via the converters, attachment folders; rejects path traversal and zip bombs. No version history (documented).
- Jira CSV reader: issues, labels, sprints by name, parent links, comments from the repeated `Comment` columns; custom fields reported as dropped except story points.
- The write stage for projects, issues, comments, labels, spaces, pages and attachments, following section 7 and the ordering in section 6.
- `--verify` reconciliation against a manifest.

**Automated tests.** Integration assertions 1–10 (9.3) on `small`, then on `medium`; zip-slip and zip-bomb tests; first `e2e/import-demo.spec.ts` covering the board, an issue, the wiki tree and search.

**Exit criteria.** Import twice yields zero diff; `pnpm import:demo` runs in CI; e2e browses imported data with no console errors.

### Phase 4. Confluence via REST

**Goal.** Full-fidelity Confluence import: versions, comments, links and attachments straight from the API.

**Build**

- Authenticated client (Cloud basic with API token; DC personal access token) restricted to the configured base URL, with paging, `Retry-After` backoff and checkpointing.
- Pages with `body.storage` (or `atlas_doc_format`), every version as a `page_versions` row with number, author, message and timestamp, `current_version_id` set to the latest.
- Page comments (flattened), attachments with resume and checksum verification, `ri:page` links resolved after all pages exist, `KEY-42` and Jira macros turned into issue chips once Phase 5 data exists (re-run with `--update`).

**Automated tests.** T2 tests for paging, 429, 5xx, 401, truncated downloads; a space with a 25-version page checked version by version; unresolved links appear as text plus warning; SSRF test (a body containing an internal URL causes zero requests); credential redaction test; first T3 run for Confluence.

**Exit criteria.** Version history and attachments reconcile with the manifest on `medium`; T3 passes against the live demo site for Confluence.

### Phase 5. Jira via REST

**Goal.** Full-fidelity issue import from the API.

**Build**

- Client for `search/jql` (`nextPageToken`, only issue IDs unless `fields` is requested, restart when a token expires), per-issue changelog beyond the 40-entry cap, comments, links, watchers, labels, attachments.
- ADF descriptions and comments through the Phase 2 converters; fields mapped per section 4.2 including status by `statusCategory`, priority and type tables with warnings for unknown values.
- Two-pass write: issues first, then parents, links, watchers and comments, because parent rules are validated (`issues_validate_parent`).
- Key sanitising and collision handling; `import_refs` stores the old key and id.

**Automated tests.** Mapper unit tests for every table row; the issue traps from 9.1 (moved issue, subtask of subtask, self-link, duplicate links, long title, unknown priority); T2 fault injection including a token that expires mid-run and an issue missing from the first page; crash-and-resume (9.3 item 4) at many points; first T3 run for Jira.

**Exit criteria.** Issues reconcile on `medium`; resume equals an uninterrupted run; T3 passes for Jira.

### Phase 6. Sprints, history and the large-project question

**Goal.** Make completed sprints, burndown and big projects behave correctly.

**Build**

- Agile API import: boards, sprints (`active`, `closed`, `future`), sprint membership; keep at most one active sprint per project and demote extras with a warning.
- History: write `sprint_issue_history` and status-change `issue_events` with their original timestamps, so velocity and burndown for completed sprints read correctly. `issue_events.actor_id` is required, so every event needs a mapped or placeholder user.
- Estimate rules (story points first, hours as fallback, cap 9,999.9).
- **Large projects.** `docs/decisions.md` supports up to 500 active issues per project and shows at most 50 per view with no pagination. A real Jira project is often bigger. Resolve decision D5 here, and re-run the scale checks (F9/K9 style) on the 2,500-issue demo project.
- Old Jira keys resolvable (decision D3), if accepted: `import_refs` feeds the exact-key redirect in search and `issueRefsFromJson`.

**Automated tests.** Closed-sprint report and burndown equal manifest values; the two-active-sprints trap; a project over the limit behaves as decided (imports with a clear warning, or pagination exists and the e2e passes); old-key lookup test; performance budget on large.

**Exit criteria.** D5 closed with a recorded decision; sprint reports reconcile; nightly large run is green.

### Phase 7. Full site

**Goal.** Move a whole instance, repeatedly, not a single project.

**Build**

- Multiple projects and spaces in one run; cross-project issue links; Confluence↔Jira references across spaces and projects.
- Users: matching, placeholder creation, invite list for people who should be invited afterwards (the app is invitation-only; no passwords or 2FA are imported).
- Incremental re-runs: `--update` re-applies only items whose source `updated` or payload checksum changed; deletions in the source are reported, not applied.
- Worklogs, custom fields, restrictions, page labels and blog posts appear in the report with counts (section 4.4).

**Automated tests.** A mutation test: change the mock source (edit an issue, add a comment, delete a page, add an attachment), re-run with `--update`, and assert that exactly those changes arrive and nothing else is touched; cross-project link resolution; the placeholder-user behaviour in the e2e; nightly T3 run with multiple projects.

**Exit criteria.** Incremental runs are exact on the mutation test; the full-site demo imports with zero failed items.

### Phase 8. Rehearsal, cutover and rollback

**Goal.** Do it for real, safely, with a way back.

**Build**

- Runbook section for the migration: prerequisites, credentials handling, the exact commands, and the verification report format (9.6).
- Always import into a **fresh, empty workspace** for rehearsals. A bad rehearsal is undone by archiving that workspace as a system admin (the admin controls already support archive and restore) and a new run starts from scratch. Cutover repeats the same commands into the final workspace.
- Rehearsal environment: restore a production-shaped backup with `scripts/restore.sh` into a scratch database and run the import there, including the time it takes and the object-store size.
- Cutover plan: announce with an admin announcement (kind `maintenance`), make Jira and Confluence read-only, run a final delta with `--update`, verify, invite people, switch links.
- Rollback: the pre-cutover backup (`scripts/backup.sh`) and restore procedure from the runbook; the Atlassian sites stay read-only and untouched for an agreed period.

**Automated tests.** The nightly pipeline run end to end on the large dataset including `--verify`; a restore-and-import rehearsal script run in CI on `medium`; the full e2e suite (existing specs plus `@import`) against the imported database.

**Exit criteria.** Two consecutive clean rehearsals; the verification report (9.6) signed off by the workspace owners; rollback exercised once.

## 11. Phase 0 decisions

D1–D4 and D6–D9 are settled; D5 is measured in Phase 6.

| ID  | Question                                                                                                      | Decision                                                                                                                                                                                                                                                     | Blocks                                                                                                                                                |
| --- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Jira and Confluence **Cloud or Data Center**? The APIs, rich-text formats and auth differ (§2).               | **Decided: both**, because this ships as a public feature. One source interface with two adapters: Cloud first (ADF, `search/jql`, API token), then Data Center (wiki markup, PAT, classic `startAt` paging). Phase 0 fixtures cover both rich-text formats. | Phase 0                                                                                                                                               |
| D2  | Unmatched users: invite, placeholder, or fold into `--fallback-user`?                                         | Matched by email: real user. Unmatched: deactivated placeholder user with a membership, so authorship and history are kept and nobody can sign in as them. Print the list so owners can invite real people.                                                  | **Decided:** matched by email; unmatched users become deactivated placeholder users with a membership, and the list is printed for follow-up invites. |
| D3  | Keep old Jira keys resolvable (`PROJ-123` links in other tools and chat)?                                     | Yes: store in `import_refs` and add an exact-key lookup that redirects to the new issue.                                                                                                                                                                     | **Decided:** yes; `import_refs` stores the old key and search resolves it to the new issue.                                                           |
| D4  | Custom fields: which map to fixed fields, which are kept?                                                     | Story points → `estimate`; every other custom field is appended to the description as a collapsed "Imported fields" table and counted in the report.                                                                                                         | **Decided:** story points → `estimate`; other custom fields go into a collapsed "Imported fields" table and the report.                               |
| D5  | Projects over the 500-active-issue limit, with 50 shown per view and no pagination.                           | Measure first (Phase 6). Either add pagination before migrating, or split large projects by JQL; do not import and hope.                                                                                                                                     | Phase 6                                                                                                                                               |
| D6  | How is the importer shipped, given `cli.js` is plain JavaScript in the image and the importer is TypeScript?  | Bundle to `import.js` during the image build and load it from `cli.js`; covered by the `import-image` CI job.                                                                                                                                                | **Decided:** bundle the importer to `import.js` at image build and load it from `cli.js`.                                                             |
| D7  | Permissions (page restrictions, issue security): import as space members or flatten to workspace-wide access? | Flatten and say so loudly in the report (current proposal); revisit only if a space contains restricted pages.                                                                                                                                               | **Decided:** flatten to workspace-wide access and state it loudly in the report.                                                                      |
| D8  | `resolved_at` is trigger-controlled and cannot be preserved on insert.                                        | Accept and document, because sprint and burndown history are read from `issue_events` and `sprint_issue_history`, which can be preserved. Reconsider only if Spike C shows a safe bypass.                                                                    | **Decided:** accept the loss; sprint and burndown history come from `issue_events` and `sprint_issue_history`.                                        |
| D9  | Does T3 (live demo site) run on every merge or nightly?                                                       | Nightly and before releases, to respect rate limits and keep secrets out of fork pull requests.                                                                                                                                                              | **Decided:** nightly and before releases, opt-in with secrets.                                                                                        |
