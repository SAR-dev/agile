# Issues filters, step 7 - fresh plan

Replaces the step-7 row of the filter sheet plan ("add every server filter as a
field"). The question: does the sheet need all of them? No. Put the **common**
filters in the sheet - the ones that map to indexed columns - and leave the rest
to the search box, Jira-style, where **SQL does the filtering**.

## Principles

- The sheet holds what most people touch often, and every field it holds maps to
  an indexed column when one exists.
- The search box accepts JQL-lite. That parser already exists
  (`lib/search/query.ts`) and already powers the search page.
- Everything executes server-side in SQL. No in-memory filtering of the whole
  list (the Board only filters its loaded window, by design).
- Common filter params keep their names, so shared URLs and saved views keep
  working.

## Split: sheet vs JQL

Indexes are from `db/schema/issues.ts` (12 on `issues`, all partial ones require
`deleted_at is null`, which the list always filters).

| Filter | URL param | Index behind it | Where |
| --- | --- | --- | --- |
| Assignee | `assignee` | `issues_assignee_idx` | **Sheet** |
| Status | `status` | `issues_status_idx`, `issues_project_status_idx` | **Sheet** |
| Type | `type` | `issues_type_idx` | **Sheet** |
| Sprint | `sprint` | `issues_sprint_idx`, `issues_project_sprint_rank_idx` | **Sheet** |
| Label | `label` | `issue_labels_label_idx` (join) | **Sheet** |
| Release | `release` | `issues_release_idx` | **Sheet** (already there) |
| Component | `component` | `issues_component_idx` | **Sheet** (already there) |
| Due date | `dueFrom` / `dueTo` | `issues_due_idx` | **Sheet** (one range row) |
| Flags | `open`, `blocked`, `watching`, `assignee=me`, `priorities` | status/assignee/watcher indexes or cheap | **Sheet** (from step 6) |
| Status category | `category` | status join, no own index | JQL (`category:doing`) |
| Priority | `priorities` | none | JQL (`priority:high` - the parser can grow it) |
| Parent / epic | `parent` | `issues_parent_idx` | JQL (`parent:DEMO-12`) |
| Custom fields | `cf_<id>` | `issue_field_values_field_idx` | JQL (`field_<key>:value`) |
| Exact key | - | key lookup | JQL (`DEMO-42`), already parsed |

The sheet does not make a query faster - it only changes the UI. What makes it
fast is that the common filters hit indexed columns, and that uncommon ones are
expressed as text the same SQL path can handle.

## The JQL path

Today `?q=` in the issues list is a plain `ILIKE` over title, description, key
and label names (`lib/issues/read-model-list.ts:105`). The search page already
parses `key:value` tokens (`lib/search/query.ts`) and turns them into SQL
(`lib/search/conditions.ts`).

Proposal:

1. In `buildPageFilters` (`lib/issues/page-filters.ts`), parse `q` with
   `parseSearchQuery` when it contains a structured token.
2. Apply the structured part as SQL conditions in `listConditions` (reuse
   `parsedConditions` where it fits), and keep the remaining text as the current
   ILIKE.
3. Use the same path for `listIssuesPage` and `countIssues`, so totals match.
4. Unknown keys and invalid values keep falling back to text - that is already
   the parser's behaviour, so there is nothing new to learn.

No second query language: one parser, one behaviour across search and the issue
list.

## Sheet layout (step 7 revised)

- Assignee, Status, Type, Sprint, Label, Release, Component, Due from/to.
- The step-6 flags stay (open, mine, watching, blocked, high priority, bugs).
- Not in the sheet: category, priority, parent, custom fields - JQL covers them.
- Apply still merges only the sheet's params (`applyIssueSheetParams`), so a
  saved view keeps everything the sheet does not show.

## Work

1. Extend `IssuesFilterSheet` (`app/w/[ws]/p/[key]/issues/issues-filter-sheet.tsx`)
   with the fields above; the page already loads statuses, sprints, labels,
   people and fields.
2. Wire JQL: parse `q` in `buildPageFilters`, extend the SQL conditions, keep the
   text fallback; same for counts.
3. Tests:
   - `tests/issues/filter-model.test.ts`: the sheet merge keeps hidden params.
   - `tests/issues/` list tests for `q=assignee:me`, `q=status:"..."`,
     `q=label:x`, an invalid token falling back to text, and count = rows.
   - `tests/search/query.test.ts` already covers the parser.
4. Docs: a JQL hint in the issues list search placeholder or a help popover, the
   user guide, the design-system filter guidance and the inventory.
5. Verify: `tsc`, `biome ci`, i18n, the issues/search unit tests, then the e2e
   check per the testing skill (production build, full suite).

## Open questions

- Status vs status category in the sheet: one `Status` multi-select is probably
  enough; category stays in JQL.
- Due range as two dates or one spec (`overdue`, `today`, `week`, `none`)? Two
  dates match the existing params; the spec is friendlier.
- Whether the step-6 flags stay in the sheet or also move to JQL - keep them:
  they are cheap and familiar.
