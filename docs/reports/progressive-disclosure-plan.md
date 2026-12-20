# Progressive disclosure for issue and wiki pages

**Status:** mostly built. What is left is listed under [Remaining](#remaining).

**Goal.** A page opens as a calm summary. Someone reading an issue or a wiki page sees the content and the few facts that matter, not a form and not every related record. Two things stay out of the way until asked for:

1. **Editing controls:** pickers, inputs, add buttons, editors, dropzones, empty sections.
2. **Detail:** full lists of people, files, links and events, and secondary metadata.

**Non-goals.** No new features, permission changes or data-model changes. Everything that was reachable before is still reachable, behind one explicit action.

## Rules

- **Read mode is the default.** Values are text, chips and lozenges. No bordered inputs.
- **Empty means hidden.** A section or field with no data is not shown. Required custom fields are the exception.
- **Summary first.** Long lists show a count and at most 3 rows, plus `Show all N`. People lists (watchers) show a count that opens a popover.
- **Show by exception.** Failing checks, open blockers and overdue dates stay visible even when their list is collapsed. Nothing else unremarkable is shown (no `Resolved` date until resolved, no zero-count reactions, no verification line until there is a state).
- **Edit in place.** Clicking a value, or its hover/focus pencil, opens the existing editor where it is. Save or Escape goes back to read mode. There is no page-wide edit mode.
- **Sections carry their own forms.** Related data lives in one divided list of collapsible sections. A section starts folded and opens when it has values. Its body stays mounted while folded, so typed drafts survive. There is no page-level Add menu.
- **Per visit only.** Fold state and expanded lists are never persisted.
- **Always reachable.** Every reveal works by keyboard and on touch, has an accessible name, and has a 44px target on touch.
- **Reuse.** The change is *when* and *how much* renders. Keep the existing pickers, dialogs and editors.

## Defaults

| Area | Default |
| --- | --- |
| Watchers | `3 watching`; the list opens in a popover |
| Other lists (children, links, dev, attachments, worklogs, mentioned-in, backlinks, related issues) | Count plus the first 3 rows |
| Issue dates | `Created ... · Updated ...`; `Resolved ...` only when resolved |
| Issue sidebar | Fields with a value, plus status and assignee; the rest behind `Show N more fields` |
| Description | Rendered content only; click or the pencil edits; empty shows `Add a description` |
| Comment composer | One quiet line; the action row appears on focus, content, files or an error |
| Issue comments | Existing paging (20 roots, latest 2 replies) |
| Wiki comments | Latest 5 roots with `Show N earlier comments`; replies preview the latest 2 |
| Wiki reactions | Only reactions with a count, plus a quiet `React` |
| Wiki header | One row of separate facts and one action cluster (see `agile-ui-fixes-plan.md`, step 10) |

## Shared kit (`components/disclosure/`)

- `collapsible-section.tsx`: `CollapsibleSection` and `CollapsibleSectionGroup`, the folded-by-default sections.
- `editable-value.tsx`: a read value with a hover/focus pencil that opens the existing picker.
- `count-popover.tsx`: a count (`3 watching`) that opens the full list.
- `summary-list.tsx`: the first N items plus `+N more` / `Show all`.
- `collapsed-composer.tsx`: a one-line trigger that expands to the real composer.

Adopters render nothing when empty, cap lists at 3, and keep secondary metadata (uploader, size, timestamps, technical detail) for the expanded or preview state.

## Remaining

- **Load on demand.** The issue page still loads every option list up front (members, candidate parents, releases, components, sprints, labels in `lib/issues/view-data.ts`). Fetch each when its picker first opens, with a loading state and the current value kept visible. Likewise, fetch the wiki member list on `@` and page permissions when the permissions dialog opens.
- **Activity tab.** Check that it shows the latest 10 events with `Show older`.
- **Issue fields rendered once.** Check that `IssueFieldsClient` is mounted once, not once per breakpoint.
- **Eye check.** Screenshots at 1280px and 390px in English and Japanese, tracked in `docs/ui-checklist.md`.

## Risks

- **Discoverability.** People may not notice a value is editable or that more sits behind a count. Mitigation: hover/focus pencil, counts styled as buttons, forms visible inside open sections.
- **Hiding too much.** A count can hide what someone needs. Keep show-by-exception items visible.
- **Hover-only reveals** lock out phones and keyboards. Every reveal also works on focus and tap.
- **Lazy option lists** need loading and error states, or a picker feels broken on first open.
