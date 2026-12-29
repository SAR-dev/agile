# Dataset for the new dev seed

Seed data for a dedicated seeder (to be written as the next step; no code here).
It replaces the removed Kaggle dataset seeder. All files live in `dataset/` and are
plain CSV/Markdown — a seeder script will read them and insert into the dev database.

## Files

| File | Contents |
| --- | --- |
| `workspace.csv` | Workspace: `kikuya` / "Kikuya" |
| `project.csv` | Project `VEGA` — "Project Vega" (ticket prefix `VEGA-`) |
| `users.csv` | 10 users (name + real `@jhor.express` emails) and their workspace `role` |
| `project-members.csv` | VEGA project roles (`lead` / `member`) by display name |
| `sprints.csv` | 3 sprints: 1 completed, 1 active, 1 planned |
| `labels.csv` | 8 project labels with colors from `LABEL_COLORS` (`lib/projects/constants.ts`) |
| `space.csv` | Wiki space `VEGA` — "Project Vega Docs", linked to project `VEGA` |
| `tickets.csv` | 20 enriched tickets, `VEGA-1` … `VEGA-20` |
| `wiki.csv` | 5 wiki pages in **Markdown** (kept as uploaded) |

## Identity

- Workspace slug: `kikuya` (name "Kikuya")
- Project key: `VEGA`, tickets `VEGA-1` … `VEGA-20`
- Wiki space key: `VEGA`

## tickets.csv columns

Uses the same column names as the Jira CSV importer (`lib/import/sources/jira-csv.ts`,
matched case-insensitively) so the values are already import-shaped:

`ticket key, summary, ticket type, status, priority, assignee, reporter, created,
updated, labels, sprint, description, story points`

- `ticket type`: `Task` (setup/infra, VEGA-1…5) or `Story` (VEGA-6…20)
- `status`: `To Do` / `In Progress` / `Done` (importer maps these to
  `todo` / `in_progress` / `done`)
- `priority`: `High` / `Medium` / `Low` (importer maps to `high` / `medium` / `low`)
- `labels`: `;`-separated, all defined in `labels.csv`
- `sprint`: sprint name; **blank = backlog**
- `assignee` / `reporter`: display names, must match `users.csv` exactly
- `created` / `updated`: ISO 8601 UTC
- `description`: original **Markdown** (see note below)

## Enrichment assumptions (by ticket content)

User areas (invented, consistent across tickets):

| User | Area | Assigned |
| --- | --- | --- |
| Elena Rostova (owner) | Product owner — reports most tickets | — |
| Marcus Vance | Backend / platform | VEGA-1, VEGA-10 |
| Priya Nair | Frontend / auth UI | VEGA-7, VEGA-12, VEGA-17 |
| Daniel Okafor | DevOps / infra | VEGA-2, VEGA-4 |
| Sofia Morales | Payments / storefront product | VEGA-19 |
| Liam Gallagher | Frontend / layout | VEGA-11, VEGA-13, VEGA-14, VEGA-18 |
| Hannah Lindqvist | Auth / security | VEGA-6, VEGA-8, VEGA-9 |
| Kenji Takahashi | Backend / data | VEGA-3, VEGA-20 |
| Chloe Dubois | Observability / QA | VEGA-5, VEGA-15 |
| Owen Mercer | SEO / content | VEGA-16 |

Sprint layout (today: 2026-12-29):

- **Vega Sprint 1** (completed, 2026-12-14 → 2026-12-27): VEGA-1, 2, 3, 11 — all `Done`
- **Vega Sprint 2** (active, 2026-12-28 → 2027-01-10): VEGA-4, 6, 7, 12, 13 — mix of `In Progress` / `To Do`
- **Vega Sprint 3** (planned, 2027-01-11 → 2027-01-24): VEGA-5, 8, 9, 10, 17, 18, 19
- **Backlog** (no sprint): VEGA-14, 15, 16, 20

Dates: created 2026-11-30 → 2026-12-18; updated up to 2026-12-28. `Done` tickets
were updated inside their sprint window; in-progress tickets were updated in the last
couple of days. Story points 2–8 by estimated size.

Reporters: mostly Elena (product owner); Sofia reports the storefront/order tickets
she "owns" (VEGA-12, 13, 14, 15, 16, 17, 18, 20).

## Description format — seeder must parse Markdown

Ticket and wiki descriptions are **Markdown** (`###` headings, `-`/`1.` lists,
`**bold**`, backtick code, ``` fenced blocks, `|` tables), not Jira wiki markup.
The Jira importer's `richText()` parses wiki markup, so the seeder should convert
Markdown → TipTap JSON directly (e.g. a markdown parser), rather than reusing
`wikiMarkupToHtml`.

## Seeding notes for the next step

- Create the 10 real users from `users.csv` (accept an invite / bootstrap path) and
  resolve ticket `assignee`/`reporter` **by display name** against them. The generic
  importer cannot do this (it matches by email and would derive placeholder
  `@imported.test` accounts), which is why this dataset needs its own seeder.
- `Elena Rostova` is the workspace **owner**; everyone else is a **member**. The
  workspace has no separate admin role — the owner is the admin.
- Project roles come from `project-members.csv`: **Marcus Vance** and
  **Kenji Takahashi** are `lead`, the other 7 are `member`. Elena has no row —
  as workspace owner she is effectively `lead` on every project
  (`effectiveProjectRole` in `lib/permissions/can.ts`).
- The wiki space `VEGA` is linked to project `VEGA` via `spaces.project_id`
  (`space.csv` `project` column) — "the project this space documents" (D1).
- Labels, sprints, project and wiki space should be created idempotently (upsert by
  key/name) so the seeder can be re-run.
- Wiki pages: flatten the 5 Markdown pages into space `VEGA` (no hierarchy needed).
