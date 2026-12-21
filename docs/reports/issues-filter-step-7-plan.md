# Issues filters, step 7

Replaces the step-7 row of the filter sheet plan ("add every server filter as a
field").

**Goal:** the common filters are fields in the sheet, the rest can be typed in
the search box as JQL-lite, and every applied filter is visible and removable.

## Decisions

- **Choose sheet fields by how often people use them,** not by index. The list
  is already scoped to one project, so an index is not a useful UI criterion.
  Check slow queries with `EXPLAIN` if they show up.
- **No schema change and no new query language.** Reuse `parseSearchQuery` and
  `parsedConditions`.
- **URL params keep their names and shapes.** `status`, `type`, `assignee`,
  `sprint`, `release` and `component` stay single-value. `label` stays a comma
  list (matches any of them).
- **JQL applies to the Issues list only.** Board and Backlog also call
  `buildPageFilters`, and the Board filters its loaded rows again in the browser
  with the raw `q` (`board-client.tsx`). `q=status:todo` would empty the Board.

| Filter | Where |
| --- | --- |
| Assignee, Status, Type, Sprint, Release, Component | Sheet, single select |
| Label | Sheet, multi-select (`components/ui/multi-select.tsx`) |
| Due from / to | Sheet, two dates |
| Open, mine, watching, blocked, high priority, bugs | Sheet, existing toggles |
| Category, parent, custom fields, due presets | Search box |
| Priority other than "high" | Search box (needs parser work, phase 3) |

## Phase 1: fix the merge, one param model

1. **Bug:** `applyIssueSheetParams` deletes `priorities` whenever the "high"
   toggle is off, so a saved view with `priorities=low` loses it on Apply.
   `clearIssueSheetParams` does the same. Remove it only if it includes `high`.
2. Describe the sheet's params once in `lib/issues/filter-model.ts` and derive
   draft, apply, clear and active chips from that. Today they are spread over
   the sheet, `chipParams`, `activeChipsFromParams` and the client.
3. Resolve toggle/field overlaps. `mine` and Assignee both write `assignee`;
   `bug` and Type both write `type`. Make each pair one draft value, so turning
   the toggle on sets the select and the reverse.

## Phase 2: sheet fields and chips

1. Add the fields to `issues-filter-sheet.tsx`. People, statuses, sprints and
   labels are already on the client. **Types are not:** load them with
   `listTypes` in `page.tsx` and pass them down.
2. Give every applied param a removable chip with a readable name ("Status: In
   progress"), and include it in Clear all. Without this, new fields filter the
   list invisibly. This includes URL-only params (`category`, `priorities`,
   `parent`, `dueBefore`, `due`, `cf_<id>`).
3. No "Unassigned" or "No sprint" option yet. `assignee` and `sprint` are passed
   to SQL as ids, so a word there is a database error. If wanted, map explicit
   values to `filters.unassigned` / `sprintId: null`.
4. Ignore malformed ids and dates in `buildPageFilters`, so a hand-edited URL
   cannot cause a server error.

## Phase 3: JQL in the search box

Ship separately from phases 1 and 2.

1. Add an opt-in to `buildPageFilters`, used by the issues page, load-more and
   baseline creation. Parse `q`; if it has a structured token, set
   `filters.jql` and put only the remaining text in `filters.search`. Otherwise
   pass `q` unchanged (the parser strips quotes and collapses spaces).
2. In `listConditions`, add `parsedConditions(ctx, workspaceId, filters.jql)`.
   List, count and trash then share it, and the needed joins already exist.
3. **Pin `assignee:me` to the creator.** Baselines store filters and re-run them
   in `diffBaseline`; an unpinned `me` would mean whoever opens the diff. Store
   the user id with `jql` and use it instead of `ctx.userId`.
4. Add `priority:` to the parser and conditions (this also adds it to global
   search). Until then `priority:high` is plain text and matches nothing useful.
5. Input behaviour: apply a query with `key:value` tokens on Enter, not on the
   350 ms debounce. Half-typed values give empty lists, and the trimmed URL
   value can overwrite a trailing space while typing.

### Behaviour to accept and document

- An unknown key or malformed value (`foo:bar`, `due:soon`) is searched as text.
  A known key with a name that does not exist (`status:nope`) matches nothing.
- Repeated `label:` means all of them; the sheet's Label means any of them.
- JQL and sheet filters combine with AND.
- A bare `DEMO-42` stays a substring text search (it also finds `DEMO-420`).
  Only `key:DEMO-42` is exact.
- `type:` needs the exact type key, unlike `status:`.
- Quoting does not escape a token: `"status:x"` is still parsed. An existing
  saved `q` containing a known `key:` will change meaning.
- Plain text stays `ILIKE` here while global search also uses full-text search.

## UI design and behaviour

Follow the design-system skill: light theme, design tokens only, 32px controls,
labels above fields, every string in `en.json` and `ja.json`. Reuse
`FilterSheet`, `FilterField`, `ActiveFilterChips` and `MultiSelect`.

### Layout

```
[Search issues or type status:todo…] (?) [Filters 3]     [Sort] [Group] [Columns] [Saved]
[Status: In progress ×] [Label: api ×] [Due from: 2027-01-05 ×]   Clear all

Filter sheet (right side; full width on phones, max-w-sm above)
┌──────────────────────────────┐
│ Filters                    × │  fixed header
├──────────────────────────────┤
│ [Open] [Mine] [Watching]     │  quick toggles
│ [Blocked] [High] [Bugs]      │
│ Assignee    [Any          ▾] │  body scrolls
│ Status      [Any          ▾] │
│ Type        [Any          ▾] │
│ Sprint      [Any          ▾] │
│ Label       [Select…      ▾] │
│ Release     [Any          ▾] │
│ Component   [Any          ▾] │
│ Due from    [date]           │
│ Due to      [date]           │
├──────────────────────────────┤
│            Clear all   Apply │  fixed footer
└──────────────────────────────┘
```

### Fields

- An unset select reads "Any". The label above it names the field.
- Status, Type, Release and Component keep the order set in the project or
  workspace. People and labels are alphabetical. Sprints list active, then
  planned, then completed.
- A field with no options (no releases, no components) is hidden, unless a
  value for it is already applied.

### How it reacts

| Action | Result |
| --- | --- |
| Open the sheet | The draft is copied from the URL, so it shows what is applied now |
| Change a field or toggle | Only the draft changes; the list stays as it is |
| Apply | URL updates, sheet closes, list, total and chips refresh together, paging restarts |
| Close with ×, Escape or outside click | Draft is discarded |
| Clear all in the sheet | Empties the draft; nothing changes until Apply |
| × on a chip | Removes that filter at once |
| Clear all beside the chips | Removes every chip at once, including URL-only ones; search, sort, group and columns stay |
| Turn on Mine or Bugs | Sets the Assignee or Type select to match; picking another value turns the toggle off |
| Apply a saved view | Search, chips and sheet all show the view's values |
| Reload or share the URL | Same list, chips and search text |

- The number on the Filters button equals the number of chips. A toggle and its
  select count once ("My issues", not also "Assignee: me").
- Chips show names, never ids. A value that no longer exists (deleted label) is
  ignored and gets no chip.
- **Loading:** keep the current rows on screen and mark the list `aria-busy`
  until the new ones arrive. No full-page skeleton, no layout jump.
- **No results:** show "No issues match" with a Clear filters button. It clears
  search and filters but keeps sort, group and columns (today it resets all).
- **Due from after Due to:** show an inline error under the fields and disable
  Apply (`FilterSheet` needs a small prop for this).
- An open issue panel stays open when filters change.

### Search box (phase 3)

- Placeholder: "Search issues or type status:todo".
- The (?) button opens a popover with examples: `assignee:me`,
  `status:"In progress"`, `label:api`, `due:overdue`, `parent:DEMO-12`,
  `key:DEMO-42`.
- Plain text filters as you type. A query with `key:value` waits for Enter; show
  "Press Enter to search" below the box meanwhile.
- The typed query stays in the box as written. It gets no chip, and the box's
  clear button removes it.

### Keyboard and accessibility

- Every control works by keyboard with a visible focus ring.
- Focus stays inside the open sheet and returns to the Filters button on close.
  Escape closes an open dropdown first, then the sheet.
- Chip buttons are labelled "Remove filter: {name}". After removal, focus moves
  to the next chip, or to the Filters button if none is left.
- The result count is announced when it changes.

## Tests

- `tests/issues/filter-model.test.ts`: apply and clear keep params the sheet does
  not own (including `priorities=low`); toggle/field pairs; one chip per param.
- `buildPageFilters`: malformed values are ignored; JQL is off without the
  opt-in.
- Database tests: `status:"..."`, `label:x`, `key:DEMO-42`, unknown name, mixed
  text and token; count equals rows; cursor paging; restricted-project scope.
- Baseline created with `assignee:me` and diffed by another user.
- `tests/search/query.test.ts`: `priority:`.
- E2E: apply a sheet field, remove its chip; close without Apply changes nothing;
  run a JQL query on the Issues list; check the sheet at phone width.

## Docs and checks

User guide, search hint or help popover (`en.json` and `ja.json` together),
design-system filter guidance, filters inventory. The mock API needs no change
(read-only, substring search). After each phase: `biome ci`, `tsc`, tests; e2e
per the testing skill.

## Done when

- Every applied filter has a chip, and removing it removes only that filter.
- Apply never changes a param the sheet does not show.
- The footer total matches the filtered rows.
- Board and Backlog search behave as before.
