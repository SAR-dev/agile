# Progressive disclosure for ticket and wiki pages

> **Development-phase data policy:** **No database backfill is required.** The product is still in the development phase: schema and terminology changes are applied destructively with fresh migrations and seed, and no data migration from old names, dual-write period or backwards-compatibility aliases are provided. Any older development database should be dropped and re-migrated rather than upgraded in place.


**Status:** mostly built. What is left is listed under [Remaining](#remaining).

**Goal.** A page opens as a calm summary. Someone reading an ticket or a wiki page sees the content and the few facts that matter, not a form and not every related record. Two things stay out of the way until asked for:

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
| Other lists (children, links, dev, attachments, worklogs, mentioned-in, backlinks, related tickets) | Count plus the first 3 rows |
| Ticket dates | `Created ... · Updated ...`; `Resolved ...` only when resolved |
| Ticket sidebar | Fields with a value, plus status and assignee; the rest behind `Show N more fields` |
| Description | Rendered content only; click or the pencil edits; empty shows `Add a description` |
| Comment composer | One quiet line; the action row appears on focus, content, files or an error |
| Ticket comments | Existing paging (20 roots, latest 2 replies) |
| Wiki comments | Latest 5 roots with `Show N earlier comments`; replies preview the latest 2 |
| Wiki reactions | Only reactions with a count, plus a quiet `React` |
| Wiki header | One row of separate facts and one action cluster |
| Ticket activity | Latest 10 entries grouped by day, with `Show older`; one readable sentence per change |

## Shared kit (`components/disclosure/`)

- `collapsible-section.tsx`: `CollapsibleSection` and `CollapsibleSectionGroup`, the folded-by-default sections.
- `editable-value.tsx`: a read value with a hover/focus pencil that opens the existing picker.
- `count-popover.tsx`: a count (`3 watching`) that opens the full list.
- `summary-list.tsx`: the first N items plus `+N more` / `Show all`.
- `collapsed-composer.tsx`: a one-line trigger that expands to the real composer.

Adopters render nothing when empty, cap lists at 3, and keep secondary metadata (uploader, size, timestamps, technical detail) for the expanded or preview state.

## Remaining

- **Ticket sidebar read mode.** Every field still renders as its picker, empty ones included (the target is values that have a value plus status and assignee, the rest behind `Show N more fields`), and watchers are still a full list rather than a `3 watching` count popover.
- **Load on demand.** The ticket page still loads every option list up front (members, candidate parents, releases, components, sprints, labels in `lib/tickets/view-data.ts`). Fetch each when its picker first opens, with a loading state and the current value kept visible. Likewise, fetch the wiki member list on `@` and page permissions when the permissions dialog opens.
- **Activity tab.** Built, see [Activity tab](#activity-tab). Only its eye check is open.
- **Ticket fields rendered once.** Done: `TicketFieldsClient` is mounted once and places the primary fields, the main column and the rest with one CSS grid. Only its eye check is open.
- **Eye check.** Screenshots at 1280px and 390px in English and Japanese, tracked in `docs/ui-checklist.md`.

## Activity tab

The Activity tab (`components/tickets/activity-log.tsx`, `ticket-activity.ts`, used by `ticket-discussion-tabs.tsx` and the side sheet in `comment-thread.tsx`) renders the whole event window as one flat list.

**What is wrong today**

- **No paging.** `eventsFor` loads the newest 200 events and every one is rendered. There is no `Show older`.
- **Same icon on every row.** `ActivityLogItem` picks an icon from `event.kind`, but `activityFrom` never sets it, so every row shows the "created" icon. The `detail` field is never filled either.
- **Wrong or missing names.** Sprint, release, component and parent changes read `from None to Someone`, because any UUID that is not a person is shown as "Someone". Label events say `added a label` without the label. Worklog events fall through to the raw type (`worklog added`) with no time amount.
- **Noisy times.** Every row carries a full date and time (`Dec 20, 2026, 3:04 PM`), and the actor's avatar sits at the far right after it, where it is easy to miss.
- **One edit, many rows.** Several changes made together (a status move plus an assignee change) show up as separate lines, so a short history looks long.

**Target**

- **Row.** Actor avatar on the left, then one sentence with the actor's name in bold: `Rafi changed Priority  Medium → High`. Time on the right, relative for the last 7 days (reuse `formatCommentTime`), with the exact date and time in the `title` and a `<time dateTime>`. The per-kind icons go away.
- **Day headings.** Entries are grouped under `Today`, `Yesterday` and then dates, so rows only need a time.
- **Grouping.** Consecutive entries by the same person within 5 minutes become one entry with a short bullet list of what changed, showing the first 3 and `+N more`.
- **Paging.** Show the latest 10 entries, then `Show N older` adds 20 at a time from the loaded window. Past the 200-event window, add a cursor like the comments use.
- **Names, not ids.** Resolve sprint, release, component and parent names on the server in `eventsFor`, so old events read correctly too. Labels show the label name, worklogs show the amount (`logged 1h 30m`), attachments and dev links show their title.
- **Long values stay out.** A description edit reads `edited the description` with no before/after text.
- **Quiet by default.** An ticket with no events beyond creation shows one line, not an empty timeline.

**Work**

- `activity-log.tsx`: new row, day headings, grouping, paging. Fix both callers (`ticket-discussion-tabs.tsx`, `comment-thread.tsx`) together.
- `ticket-activity.ts`: build the new entry shape, add the missing event types, stop showing `Someone` for non-person ids.
- `lib/tickets/read-model-detail.ts`: batch-resolve names for ids in event payloads.
- `messages/en.json` and `messages/ja.json` together: the new sentences, `Show N older`, `Today`, `Yesterday`.
- Tests: unit tests for grouping, day headings and paging; update the showcase demo and `docs/ui-checklist.md`.

**Done when:** a long ticket opens its Activity tab to about 10 short, correctly worded entries grouped by day, no row says `Someone` or shows a raw event type, and older history is one click away.

## Risks

- **Discoverability.** People may not notice a value is editable or that more sits behind a count. Mitigation: hover/focus pencil, counts styled as buttons, forms visible inside open sections.
- **Hiding too much.** A count can hide what someone needs. Keep show-by-exception items visible.
- **Hover-only reveals** lock out phones and keyboards. Every reveal also works on focus and tap.
- **Grouped activity** can hide a change inside a `+N more`. The first 3 are always shown and the exact time stays in the tooltip.
- **Lazy option lists** need loading and error states, or a picker feels broken on first open.
