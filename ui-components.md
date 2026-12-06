# UI Components Inventory (Warm Paper)

Checklist of every UI component the app needs, taken from `pages-plan.md`. `[x]` = built in the repo, `[ ]` = still to build. "Phase" is the first phase that needs it (see `project-plan.md` section 6). Build each piece in `components/ui` (or the feature folder), add it to `/showcase`, and follow `.claude/skills/design-system/SKILL.md`.

## 1. Built

### Primitives (`components/ui`)

- [x] Button (default, secondary, subtle, ghost, destructive, link; sm, icon)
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
| [ ]  | Form (react-hook-form + Zod wrapper, field error text) | every form                                                   | 1     |
| [ ]  | AlertDialog (confirm)                                  | delete, archive, remove member, disable 2FA, restore version | 2     |
| [ ]  | Combobox (searchable select)                           | assignee, label, parent, link-issue search                   | 3     |
| [ ]  | Multi-select / tag input                               | labels, bulk-paste invite emails                             | 2     |
| [ ]  | Date picker + Calendar                                 | due date, sprint dates                                       | 3     |
| [ ]  | Progress bar                                           | epic, sprint, child-issue progress                           | 3     |
| [ ]  | Alert / Banner                                         | archived page, recovery-code reminder, edit conflict         | 1     |
| [ ]  | Switch                                                 | notification prefs, AI feature toggles                       | 4     |
| [ ]  | Collapsible / Accordion                                | backlog sections, epic children                              | 3     |
| [ ]  | Breadcrumb (component)                                 | page headers, issue page                                     | 2     |
| [ ]  | Scroll area                                            | panels, lists                                                | 2     |
| [ ]  | Kbd                                                    | shortcut hints                                               | 2     |
| [ ]  | Spinner                                                | buttons, loading                                             | 2     |
| [ ]  | Hover card                                             | issue chip preview                                           | 6     |
| [ ]  | Context menu                                           | card and row actions                                         | 8     |
| [ ]  | Toggle group                                           | group by, view toggles                                       | 9     |
| [ ]  | Avatar group                                           | assignee filter, watchers                                    | 8     |
| [ ]  | Stat tile                                              | sprint report, AI usage                                      | 8     |
| [ ]  | Chart (Recharts, themed)                               | burndown, AI usage by day                                    | 8     |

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

- [ ] Issue panel and full-page layout (content left, field column right)
- [ ] Field row (label plus inline-editable value)
- [ ] Pickers: status, assignee, priority, type, sprint, estimate, parent, labels, due date
- [ ] Inline title edit
- [ ] Watch button and watchers list
- [ ] Issue chip (inline, live status)
- [ ] Blocked badge
- [ ] Child issues list with progress and "Add child"
- [ ] Linked issues group
- [ ] Link issue dialog
- [ ] Create issue dialog (with AI smart-create area)
- [ ] Filter bar (text, chips, sort, group by, column visibility, saved filters)
- [ ] Bulk action bar
- [ ] Comment composer (@mention, upload)
- [ ] Comment item (threaded replies one level, hover toolbar, reactions, edited and deleted markers)
- [ ] Mention popover
- [ ] Activity log item
- [ ] Attachments: dropzone, thumbnail grid, file row
- [ ] Image and file lightbox

## 5. Board, backlog and sprints (Phases 8 and 9)

- [ ] Sortable board card and column (dnd-kit, drop zone, drag overlay)
- [ ] Swimlane header (group by assignee or epic)
- [ ] Backlog row (32px, drag handle)
- [ ] Sprint section header (name, dates, goal, points, Start sprint)
- [ ] Inline create row
- [ ] Multi-select toolbar
- [ ] Start sprint dialog
- [ ] Complete sprint dialog
- [ ] Epic row (progress bar, expandable children)
- [ ] Burndown chart
- [ ] Scope-change list

## 6. Wiki (Phase 7)

- [ ] Page tree (drag to reorder and nest, tree item, "+ Page")
- [ ] Space card
- [ ] Page card
- [ ] Editor shell (TipTap): toolbar, slash menu, bubble menu
- [ ] Editor nodes: callout, issue chip, mention, task list, table, code block, image
- [ ] Outline (table of contents)
- [ ] Reading column (760px)
- [ ] Inline comment marker and popover
- [ ] Draft-saved indicator
- [ ] Conflict banner (View their version, Overwrite, Copy my changes)
- [ ] Template picker
- [ ] Version list
- [ ] Diff viewer (side by side or inline)
- [ ] Space access table (per-user view, edit, admin)

## 7. Notifications and home (Phases 3, 4, 9)

- [ ] Notification item (actor, sentence, chip, excerpt, unread dot)
- [ ] Day group header
- [ ] Notification settings matrix (type by in-app and email)
- [ ] Home section card
- [ ] Active-sprint mini card (days left, progress)
- [ ] Recent and starred rows

## 8. Settings and admin (Phases 2, 5, 10)

- [ ] Members table with role select
- [ ] Invite dialog (multi-email, role)
- [ ] Pending invites table (resend, revoke)
- [ ] Danger zone block
- [ ] Storage breakdown bar
- [ ] Largest-files list
- [ ] AI settings switch rows
- [ ] Budget meter
- [ ] Indexing status
- [ ] AI usage table

## 9. AI (Phase 10)

- [ ] AI strip (Summarize, Similar issues, Suggest breakdown)
- [ ] AI preview card (Accept, Edit, Discard, "AI draft" label)
- [ ] Sparkles action button
- [ ] Cited source chips (Ask answers)
- [ ] Streaming text and loading state

## 10. System and overlays (Phases 2 and 11)

- [ ] 404 page
- [ ] 500 page (reference id, Retry, Home)
- [ ] No-access page
- [ ] Maintenance page (static, served by Caddy)
- [ ] Error boundary with Retry
- [ ] Keyboard shortcuts dialog (`?`)
- [ ] Skeleton variants (row, card, panel)

## Suggested build order

1. **Phase 1:** Form, Alert, Auth card, OTP input, Resend button, 2FA stepper, QR box, Recovery codes, Sessions row, Avatar uploader.
2. **Phase 2:** AlertDialog, Multi-select, Breadcrumb, Scroll area, Kbd, Spinner, Members table, Invite dialog, Danger zone, 404 and 500 pages.
3. **Phase 3:** Combobox, Date picker, Progress, Collapsible, issue panel and pickers, create issue dialog, filter bar, child issues.
4. **Phase 4 to 6:** comments, notifications, attachments, linked issues, Switch, Hover card.
5. **Phase 7:** wiki set.
6. **Phase 8 and 9:** sprint, backlog and board set, Chart.
7. **Phase 10 and 11:** AI set, polish pages.
