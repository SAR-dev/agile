# UI Components Inventory (Warm Paper)

Checklist of every UI component the app needs, taken from `docs/pages-plan.md`. `[x]` = built in the repo, `[ ]` = still to build. "Phase" is the first phase that needs it (see `docs/project-plan.md` section 6). Build each piece in `components/ui` (or the feature folder), add it to `/showcase`, and follow `.claude/skills/design-system/SKILL.md`.

## 1. Built

### Primitives (`components/ui`)

- [x] Button (default, secondary, subtle, ghost, destructive, link; default, sm, lg, icon, icon-sm)
- [x] Input, Textarea
- [x] Label
- [x] Select
- [x] Checkbox
- [x] Separator
- [x] Avatar, UserAvatar (soft tint from user id)
- [x] Tooltip
- [x] Popover
- [x] Dialog
- [x] Sheet (right panel, 60% width)
- [x] Dropdown menu
- [x] Tabs (underline)
- [x] Table (dense, 32px rows)
- [x] Command (palette)
- [x] Toast (sonner)
- [x] Skeleton

### Custom (`components/ui`, `components/issues`, `components/shell`)

- [x] Lozenge, StatusLozenge, AiDraftLozenge
- [x] PriorityIcon, TypeDot, IssueKey
- [x] EmptyState
- [x] IssueCard (board card)
- [x] Rail, Sidebar, Topbar, AppShell

## 2. Generic primitives still missing

| Done | Component                                              | Used for                                                     | Phase |
| ---- | ------------------------------------------------------ | ------------------------------------------------------------ | ----- |
| [x]  | Form (react-hook-form + Zod wrapper, field error text) | every form                                                   | 1     |
| [x]  | AlertDialog (confirm)                                  | delete, archive, remove member, disable 2FA, restore version | 2     |
| [x]  | Combobox (searchable select)                           | assignee, label, parent, link-issue search                   | 3     |
| [x]  | Multi-select / tag input                               | labels, bulk-paste invite emails                             | 2     |
| [x]  | Date picker + Calendar                                 | due date, sprint dates                                       | 3     |
| [x]  | Progress bar                                           | epic, sprint, child-issue progress                           | 3     |
| [x]  | Alert / Banner                                         | archived page, recovery-code reminder, edit conflict         | 1     |
| [x]  | Switch                                                 | notification prefs, AI feature toggles                       | 4     |
| [x]  | Collapsible / Accordion                                | backlog sections, epic children                              | 3     |
| [x]  | Breadcrumb (component)                                 | page headers, issue page                                     | 2     |
| [x]  | Scroll area                                            | panels, lists                                                | 2     |
| [x]  | Kbd                                                    | shortcut hints                                               | 2     |
| [x]  | Spinner                                                | buttons, loading                                             | 2     |
| [x]  | Hover card                                             | issue chip preview                                           | 6     |
| [x]  | Context menu                                           | card and row actions                                         | 8     |
| [x]  | Toggle group                                           | group by, view toggles                                       | 9     |
| [x]  | Avatar group                                           | assignee filter, watchers                                    | 8     |
| [x]  | Stat tile                                              | sprint report, AI usage                                      | 8     |
| [x]  | Chart (Recharts, themed)                               | burndown, AI usage by day                                    | 8     |

## 3. Auth and account (Phase 1)

- [x] Auth card layout (single centered card)
- [x] OTP input (six boxes, auto-advance, paste)
- [x] Resend button with 60-second countdown
- [x] 2FA wizard stepper
- [x] QR code box
- [x] Recovery codes block (Copy, Download, show once)
- [x] Sessions table row (device, IP, last active, Revoke)
- [x] Avatar uploader (upload, remove)

## 4. Issues (Phases 3 to 6)

- [x] Issue panel and full-page layout (content left, field column right)
- [x] Field row (label plus inline-editable value)
- [x] Pickers: status, assignee, priority, type, sprint, estimate, parent, labels, due date
- [x] Inline title edit
- [x] Watch button and watchers list
- [x] Issue chip (inline, live status)
- [x] Blocked badge
- [x] Child issues list with progress and "Add child"
- [x] Linked issues group
- [x] Link issue dialog
- [x] Create issue dialog (with AI smart-create area)
- [x] Filter bar (text, chips, sort, group by, column visibility, saved filters)
- [x] Bulk action bar
- [x] Comment composer (@mention, upload)
- [x] Comment item (threaded replies one level, hover toolbar, reactions, edited and deleted markers)
- [x] Mention popover
- [x] Activity log item
- [x] Attachments: dropzone, thumbnail grid, file row
- [x] Image and file lightbox

## 5. Board, backlog and sprints (Phases 8 and 9)

- [x] Sortable board card and column (dnd-kit, drop zone, drag overlay)
- [x] Swimlane header (group by assignee or epic)
- [x] Backlog row (32px, drag handle)
- [x] Sprint section header (name, dates, goal, points, Start sprint)
- [x] Inline create row
- [x] Multi-select toolbar
- [x] Start sprint dialog
- [x] Complete sprint dialog
- [x] Epic row (progress bar, expandable children)
- [x] Burndown chart
- [x] Scope-change list

## 6. Wiki (Phase 7)

- [x] Page tree (drag to reorder and nest, tree item, "+ Page")
- [x] Space card
- [x] Page card
- [x] Editor shell (TipTap): toolbar, slash menu, bubble menu
- [x] Editor nodes: callout, issue chip, mention, task list, table, code block, image
- [x] Outline (table of contents)
- [x] Reading column (760px)
- [x] Inline comment marker and popover
- [x] Draft-saved indicator
- [x] Conflict banner (View their version, Overwrite, Copy my changes)
- [x] Template picker
- [x] Version list
- [x] Diff viewer (side by side or inline)
- [x] Space access table (per-user view, edit, admin)

## 7. Notifications and home (Phases 3, 4, 9)

- [x] Notification item (actor, sentence, chip, excerpt, unread dot)
- [x] Day group header
- [x] Notification settings matrix (type by in-app and email)
- [x] Home section card
- [x] Active-sprint mini card (days left, progress)
- [x] Recent and starred rows

## 8. Settings and admin (Phases 2, 5, 10)

- [x] Members table with role select
- [x] Invite dialog (multi-email, role)
- [x] Pending invites table (resend, revoke)
- [x] Danger zone block
- [x] Storage breakdown bar
- [x] Largest-files list
- [x] AI settings switch rows
- [x] Budget meter
- [x] Indexing status
- [x] AI usage table

## 9. AI (Phase 10)

- [x] AI strip (Summarize, Similar issues, Suggest breakdown)
- [x] AI preview card (Accept, Edit, Discard, "AI draft" label)
- [x] Sparkles action button
- [x] Cited source chips (Ask answers)
- [x] Streaming text and loading state

## 10. System and overlays (Phases 2 and 11)

- [x] 404 page
- [x] 500 page (reference id, Retry, Home)
- [x] No-access page
- [x] Maintenance page (static, served by Caddy)
- [x] Error boundary with Retry
- [x] Keyboard shortcuts dialog (`?`)
- [x] Skeleton variants (row, card, panel)

## Suggested build order

1. **Phase 1:** Form, Alert, Auth card, OTP input, Resend button, 2FA stepper, QR box, Recovery codes, Sessions row, Avatar uploader.
2. **Phase 2:** AlertDialog, Multi-select, Breadcrumb, Scroll area, Kbd, Spinner, Members table, Invite dialog, Danger zone, 404 and 500 pages.
3. **Phase 3:** Combobox, Date picker, Progress, Collapsible, issue panel and pickers, create issue dialog, filter bar, child issues.
4. **Phase 4 to 6:** comments, notifications, attachments, linked issues, Switch, Hover card.
5. **Phase 7:** wiki set.
6. **Phase 8 and 9:** sprint, backlog and board set, Chart.
7. **Phase 10 and 11:** AI set, polish pages.
