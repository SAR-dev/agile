# User guide

This is a short walkthrough of the app for people invited to a workspace. No
technical background is needed. Unfamiliar words are explained in
[`glossary.md`](glossary.md). For internals, see `architecture.md`; for
launching it with Docker, see `docker.md`, and for operating a server, see
`runbook.md`.

## In this guide

- [Who can do what](#who-can-do-what)
- [Getting access](#getting-access)
- [Signing in and security](#signing-in-and-security)
- [Finding your way around](#finding-your-way-around)
- [Issues](#issues)
- [AI assistance](#ai-assistance)
- [Language](#language)
- [Boards, backlog and sprints](#boards-backlog-and-sprints)
- [Statuses, types and custom fields](#statuses-types-and-custom-fields)
- [Releases, components, roadmap and reports](#releases-components-roadmap-and-reports)
- [API, webhooks and automations](#api-webhooks-and-automations)
- [Wiki](#wiki)
- [To-do list](#to-do-list)
- [Search and shortcuts](#search-and-shortcuts)
- [Notifications and settings](#notifications-and-settings)
- [Installing the app on your device](#installing-the-app-on-your-device)
- [Common questions](#common-questions)

## Who can do what

There are three roles across the whole app:

| Role             | What it means                                | Typical abilities                                                                                                                                                                                                                                          |
| ---------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Member**       | Anyone invited to a workspace.               | See every project in the workspace; create and edit issues, comments and sprints; use the wiki according to each space's access level.                                                                                                                     |
| **Owner**        | A member with extra rights in one workspace. | Everything a member can do, plus manage members, invites and storage in **Settings**, and create wiki spaces and set who can access them.                                                                                                                  |
| **System admin** | An operator of the whole installation.       | Use the **System admin** area (users, workspaces, health, audit, announcements) to run the instance. System admin alone grants no access to workspace contents — that still requires membership like anyone else. Granted only by whoever runs the server. |

If you cannot see or do something, ask a workspace owner. Most gaps are about
membership or wiki space access.

On top of workspace roles, a project can be **restricted to listed people**
with per-project roles: **lead** (administers the project), **member** (works
on issues as usual) and **viewer** (can look, cannot change anything). While
nobody is listed, every workspace member keeps access as before; workspace
owners are always leads. Leads manage the list under **Project settings →
Project members**. Unlisted members simply do not see a restricted project.

## Getting access

The home page at `/` is a public overview of the product with a **Sign in**
button; signed-in people skip it and land in their workspaces. This is an
invitation-only app. There is no "create account" button. A workspace owner
sends an invite by email; open the link, confirm the prefilled email address,
choose a name and accept. If you already have an account, sign in first and
then accept the invite from the link.

## Signing in and security

1. On the sign-in page (`/login`), enter the email address on your invite. A
   six-digit code is sent by email (or use the magic link).
2. Enter the code on the next screen. Codes expire after 10 minutes and allow
   five attempts; use **Resend** after the cooldown if needed.
3. If two-factor authentication is enabled, enter the six-digit code from
   your authenticator app, or one of your recovery codes, on the next screen.
4. Under **Account → Security** you can set up 2FA, regenerate recovery codes,
   review active sessions and sign out other devices. Disabling 2FA requires
   a fresh code. Sessions show when they were created, list this device first
   and are paged. **Account → Workspaces** lists the workspaces you belong to
   (searchable and paged); leaving one is in the row menu and asks for
   confirmation. A sign-in link that is expired or already used lands on a
   "This sign-in link isn't valid" page with a way to request a new one.

Unknown email addresses get the same response as known ones — the app
deliberately does not reveal who has an account.

After signing in you return to where you left off: the last project you
opened, or else the last workspace you visited. If you belong to exactly one
workspace, the workspace picker (`/w`) is skipped entirely. To switch somewhere
else, open the workspace name at the top of the rail; **All workspaces** there leads to the picker.

## Finding your way around

The left rail holds the global areas. At the top is the workspace menu (your
workspaces and **All workspaces**), then **Home** and your
[To-do list](#to-do-list), then the **Workspace** group (Meetings, Reports,
Wiki), then **Projects** with your project list (select the **Projects**
heading to see them all). **Settings** and your account
are pinned at the bottom. Admins also reach **System admin**. Exactly one
rail item is highlighted for the page you are on. The second sidebar is
specific to the area. Home lists its views (Assigned to me, Watching, Mentions
and replies, Active sprints, Recent, Starred, Activity, Saved views) with counts,
and Reports lists the reports grouped Flow / Team / Plan; each page shows one
view at a time, chosen in the sidebar and kept in the URL (`?view=`), so every
view is linkable. Projects and Search have no sidebar yet (the page uses the full
width); Notifications lists its filters (All, Unread, Mentions,
Snoozed, Archived) with counts, and the chosen filter is in the URL
(`?filter=mentions`). Inside a
project it starts with **Overview**, then **Work** (Board, Backlog, Issues,
Triage), **Plan** (Epics, Sprints, Roadmap, Releases, Calendar), **Team**
(Meetings, Docs) and **Insights** (Reports, Baselines), then Project settings
below a divider. Triage only appears when the project enables it, with a
count of queued items, Docs only when a wiki space is linked to the project,
and Reports opens the workspace reports already filtered to the project. The wiki sidebar shows All spaces and the current
space; the settings, account and admin pages have their own groups. Starred
projects and spaces appear under it (and as tabs on phones), and the entry for
the page you are on is highlighted.
From 1280px up you can drag the sidebar's right edge to change its width. On
the full issue page (from 1024px) the left edge of the Details column drags the
same way; the side panel on the board and lists keeps its fixed layout. Widths
are remembered in this browser. Double-click an edge to reset it, or focus it
and use the arrow keys.

Every sidebar entry has an icon, also when the sidebar is collapsed to icons
(768 to 1279px). The rail, the sidebar and the top bar stay fixed while the page
scrolls; a long sidebar scrolls inside itself. The top bar has breadcrumbs (they
start at the project or page, because the rail tile already names the workspace),
search (`⌘K`), **+ Create**, the notification bell and the account menu (your
avatar: Profile, Account settings, Log out). In a project the
sidebar heading is the project name; to switch project use **Projects** in the
rail, the Starred list or `⌘K`.

Useful keys: `C` create an issue, `/` or `⌘K` search, `G O` overview, `G B` board, `G I`
issues, `G W` wiki, `G H` home, `G D` home (dashboard alias), `G E` epics, `G S` sprints,
`G R` roadmap, `G N` notifications, `E` edit the description, `M` write a comment, `?` list
shortcuts, `Esc` close a dialog or panel. Shortcuts are ignored while you are
typing in a text field or editor — inside the wiki editor, `/` opens the block
menu instead of search.

## Issues

- **Create** from the top bar, a project page, the board's `+ Create`, or
  `C`. The form asks for project, type, summary, description (plain text),
  assignee, priority, sprint and due date. It also asks for a parent for a
  subtask, and for any required custom field. Set everything else on the issue
  page. Press `Enter` in the summary, or `Ctrl/⌘+Enter` anywhere, to create.
- **Quick create** sits under the issue list. Type a title and press `Enter`:
  the issue is created, the field stays ready for the next one, and a toast
  links to the new issue. The title is a single line that wraps (the field
  grows, then scrolls), so `Enter` never adds a line break. `Esc` clears the
  field, and **More options** opens the full create dialog with the title
  already filled in.
- **Description** is rich text: headings, lists, task lists, quotes, code,
  tables, links and inline images. Paste or drop images to attach them; they
  are stored as attachments, not remote image URLs. Edits are kept locally
  until you press **Save**, and a save against a newer version warns instead
  of overwriting someone else's change.
- **Fields** on the right: status, assignee, priority, type, sprint, release,
  component, estimate, labels, due date, parent, watchers — plus any custom
  fields the project defines (see below). Inline editors save immediately with
  a confirmation toast.
- **Attachments** can be dropped anywhere on the issue page or added from the
  **Attachments** section. Pasted/dropped files upload with a progress indicator;
  failed uploads can be retried or cancelled. Image attachments have a
  preview and a delete button.
- **Comments** support one level of replies, `@mentions`, reactions and
  attached files, with light formatting (bold, italic, links, lists, quotes, code) and inline images. `Ctrl/⌘+Enter` submits.
  The comment box rests as one quiet line; click it (or press `M` anywhere
  outside a text field) and its tools appear: `@`, attach, formatting, **Cancel**
  and **Comment**. The formatting toggle opens one row of buttons above the text
  (it scrolls sideways on a phone). `Esc` leaves an empty box; a draft is kept
  while you click elsewhere. Mentions notify the mentioned person
  and add them as a watcher. The newest threads come first (20 at a time —
  use **Show older comments** for the rest); long threads start collapsed to
  their latest replies with a **View all replies** expander, then **Show older
  replies** loads one more chunk at a time, and **Show fewer replies** folds
  them back. Each comment has a copyable permalink (link icon in its toolbar)
  that opens the issue with that comment revealed. Reactions are picked from
  a horizontal emoji row; which emojis a project offers is chosen by system
  admins under **Settings → Comment reaction emojis** (wiki page reactions use
  the shared default set).
- **Links** relate issues as blocks / is blocked by / relates to / duplicates
  / is duplicated by. Blocked issues show a badge on cards and rows.
- **Watchers** receive notifications about changes; use the eye button in the
  header to watch or unwatch. To add or remove other people, open the watcher
  count under **Watchers**, search by name and click a person; each change
  saves at once.
- **Quick view**: clicking a card, list row or backlog title opens the issue
  in a side sheet straight away (no page reload). The sheet is a real
  history entry, so **Back** closes it and **Forward** reopens it, and the
  link is shareable — but `Ctrl`/`⌘`+click (or middle-click) opens the full
  issue page in a new tab instead. Closing the sheet returns focus to the
  card or row you opened it from. An issue you cannot access shows an
  explanation in the sheet rather than retrying forever.

Subtasks inherit their parent's sprint unless you choose another. Deleting an
issue is a soft delete; its activity history remains.

## AI assistance

A workspace can connect its own OpenAI-compatible AI server (OpenAI,
OpenRouter, vLLM, LM Studio, Ollama and similar). The feature is optional and
stays off until a workspace owner sets it up.

- **Connect a server (owners).** Open **Settings → AI**, enter the **Base URL**
  (the API root, for example `https://api.openai.com/v1` or
  `http://192.168.1.20:11434/v1`), the **Model** name and, if the server needs
  one, the **API key**. Choose **Save changes**, then **Test connection** to
  check it, and switch on **Enabled**. The saved key is shown only as a mask;
  leave the key field empty to keep it, or choose **Remove saved key** to
  delete it.
- **Draft an issue description.** Open an issue and choose the **Edit** (pencil)
  button next to the description, double-click the description text, or press
  `E`. (The title works the same way: double-click it, use its pencil, or focus
  it and press Enter.) The **AI draft** button (a sparkle icon) in the editor
  toolbar opens a dialog: add an optional instruction such as "focus on steps
  to reproduce", then choose **Generate draft**. Review the result and choose
  **Insert below**, **Replace description** (asks first) or **Discard**.
  Nothing is saved until you press **Save**.
- The draft is written in your interface language; the dialog shows which
  language that is. You can ask for a different language in the instruction.
- Issue and page content is sent to the workspace's AI server when you use
  these features. Members can use AI on work they can edit; only owners can
  change the server settings.

## Language

The app is available in English and Japanese.

- **Signed in:** open **Account → Profile** and choose a language under
  **Language**. The choice is saved to your account and applies on every
  device.
- **Signed out:** use the language links at the bottom of the sign-in page.
  They apply to this browser until you sign in.
- The interface, dates, emails and error messages change language. What people
  write - issues, pages, comments, labels and names - is never translated.

## Boards, backlog and sprints

- **Board** shows the active sprint in your workspace's status columns (To
  do, In progress, Done by default — owners can add more under **Settings →
  Statuses**). Drag a card by its ⋮⋮ grip (mouse, touch or keyboard) to change
  its status or order. **Nothing is saved until you press Submit.** A moved card
  has a teal outline and a **Not saved** tag (with its old status if the column
  changed) and an **Undo** link; the bar at the bottom counts the changes and has
  **Discard** and **Submit**. Cards are saved one at a time: any that fail (for
  example a blocked issue, a status change your workflow does not allow, or an
  issue changed since you moved it) stay marked with the reason. The board asks
  before you reload or leave with unsaved changes; the browser's Back button
  inside the app does not ask. Edits in the issue panel still save at once.
  Dragging near the top or bottom scrolls the page. Cards show key, title, assignee,
  priority, points and a blocked badge. **Filters** opens a sheet for assignee,
  label, type, epic, my issues and blocked; the text search stays in the toolbar
  and the applied filters show as chips you can remove. On the Backlog, **Epics**
  in that sheet lists the project's epics; picking one shows everything under it
  (not the epic itself). Assignee, label, type
  and epic take several values: an issue matches any value within a filter and
  every filter you set (**My issues** counts as one more assignee). When columns
  run off screen, move the pointer to the left or right edge and rest it on the
  arrow to scroll, or click the arrow to move one column; dragging a card to an
  edge scrolls too.
- **Issues list** is sortable and groupable (by status, assignee, epic,
  release or component); use **Columns** to hide fields and **Saved** for
  built-in filters (My open issues, Blocked, Bugs) or to save your current
  filter to your account. **Filters** opens a sheet with quick toggles (open,
  mine, watching, blocked, high priority, bugs) and fields for assignee, status,
  type, sprint, labels (any of them), release, component and a due date range.
  Each applied filter shows as a chip you can remove; **Clear all** removes them
  all. A saved view keeps the filters the sheet does not show — tick **Share with everyone** when saving to make it
  visible to the whole workspace. To change several issues at once, tick the
  checkboxes at the start of their rows (or the box in the header to select the
  whole list); a bar appears where you can change their status or assignee in
  one step. If some issues cannot be updated, a message tells you how many.
- **Backlog** shows collapsible sprint sections plus the backlog. Drag a row by
  its handle to reorder it or move it between sections; **Move** does the same
  for the selected rows. Moves are marked **Not saved** until you press
  **Submit** (**Discard** or **Undo** drops them), and you are warned before
  leaving with unsaved moves. Starting or completing a sprint is disabled until
  then.
- **Sprints**: owners and members can create, start and complete sprints.
  Starting a sprint sets its dates and goal; only one sprint per project can
  be active. Completion lists unfinished issues and moves them to the
  backlog, another sprint or a new one, and records sprint history. The sprint
  report shows committed/completed points, carried-over work, scope changes
  and a burndown chart. The sprints page also charts **velocity** (points
  completed per finished sprint) and **cumulative flow** (how many issues sat
  in each status category over the last 30 days).

## Statuses, types and custom fields

Workspaces and projects adapt without code changes:

- **Statuses** (workspace owners, **Settings → Statuses**): rename, recolor,
  recategorize and reorder the board columns, or add your own (for example
  "In review"). Every status belongs to a category — To do, In progress or
  Done — and boards, sprint completion and reports bucket by category, so
  "done" always means the Done category. Archiving is blocked while issues
  still use a status.
- **Issue types** (owners, **Settings → Issue types**): each type has a color
  and a _parent rule_ — top-level types (like epics) take no parent, child
  types sit under them, and subtasks must have a parent, all enforced by the
  app. The default set is Epic, Story, Task, Bug and Subtask.
- **Custom fields** (project leads, **Project settings → Custom fields**):
  text, number, select (with your own options), user, date or checkbox fields,
  optionally required. Values are edited in the issue's field column and the
  create dialog, and validated like built-in fields. A field's kind cannot be
  changed after creation; archiving a field hides it from forms but keeps
  stored values.

## Releases, components, roadmap and reports

- **Releases and components** (project leads, **Project settings**): a
  release is a named target with a lifecycle (planned → active → released, or
  archived) and start/release dates; a component is a sub-area of the product
  with an optional lead. Assign them to issues from the fields column — they
  show as columns, filter chips and grouping on the issues list.
- **Roadmap** (project sidebar): a full-height timeline. The left column is a
  tree of epics, their issues and subtasks, with done/total child counts;
  undated issues keep a row with an empty track. Drag the column edge to resize
  it. Sprints and releases sit in lanes under the date header. Zoom by Weeks,
  Months or Quarters, and use **Today** to jump back. Drag an issue bar (or its
  edges, or use the arrow keys) to reschedule it — successors that would start
  before their blocker ends shift with it, after a confirmation preview.
  Epic bars can be moved too; only the epic's own dates change. Click or drag
  on an empty track to schedule an undated issue. Click a title or bar to open
  the issue. Search and filter by epic, type, status or assignee (parents of a
  match stay visible, and the filters are kept in the address). **Add epic**
  and the **+** on a row create work in place.
  To add a dependency, hover a bar and drag the dot after it onto the bar it
  blocks (from the keyboard, use **Link** in the issue). A link that would form
  a loop is refused. Click an arrow, or focus it and press Enter, to see it and
  remove it. A dashed red arrow means the blocked work starts before its blocker
  ends; these, and work outside its epic's own dates, are listed under
  **Scheduling warnings** and marked on the row. Zoom and collapsed rows are
  remembered in this browser for each project.
- **Calendar** (project sidebar): the same dated issues on a month grid by
  start/due date, with status, overdue, assignee, type and sprint in the
  **Filters** sheet. Undated issues are not shown; click a
  chip to open the issue.
- **Meetings** (project sidebar): lightweight meeting records with attendees
  and outcomes. Creating a meeting also creates its agenda as a wiki page in
  a space you choose — edit it there like any page. Action items can be
  turned into issues in the project with one click; until then an action item
  can be renamed or removed. Action items can also carry an assignee and a
  due date (both carried onto the created issue) and can be reordered.
  **New meeting** and **Edit meeting** open their own pages (the meeting list
  and the meeting page link to them) rather than a pop-up, so the form has
  room and the address can be shared. **Cancel** returns to the list or the
  meeting; if you changed anything it asks before discarding, and closing or
  reloading the browser tab warns too. Saving an edit returns you to the
  meeting. Archived meetings and people who cannot edit them have no edit
  page: they are sent back to the meeting.
  Meetings can have a start time, duration, location or video link, and a
  type (standup, planning, retro, review, other). Attendees are added from
  the **Attendees** card beside the form: search by name, pick a person and
  they join the card's list (pick again or use the remove button to take them
  off). The form's date and start time move together, and **Today**,
  **Tomorrow** and duration presets fill the common values. Attendees are
  notified when invited or rescheduled and reminded on the day. Meetings appear on
  the project calendar and in search, and meetings you attend appear in
  your personal calendar feed. The creator or a project lead can archive a
  meeting; archived meetings leave lists, calendar, feed and search until
  restored. Outcomes are recorded on the meeting itself (the
  agenda page holds the agenda and notes), shown as text with an **Edit** button
  for people who can change them. The list groups upcoming meetings by day
  (**Today**, **Tomorrow**, then the date), with a row per meeting showing its
  time, type, live-link and attachment marks, attendees and action-item
  progress; past meetings stay behind **Load more**. The search box and the
  **Filters** sheet (type, project, show archived) run on the server, so they
  cover the whole list rather than the loaded rows. When nothing matches, **Clear filters** resets them. Times and day groups follow your saved time zone. The meeting page is a reading view: a
  time-state label (Upcoming, Today, Past, Archived), a **Join** button named
  after the provider detected from the link (Zoom, Google Meet, Microsoft Teams),
  archive/restore under the **…** menu, and **Copy invite details**. Attendees
  and a details card (location, live link with copy, creator, last update) sit
  beside the agenda, outcomes, action items and files. The meeting form's link
  field is **Live meeting link** and labels the detected provider as you type.
  If someone else
  changed the meeting while you were editing, saving is refused and your text
  stays so you can reload and retry. If you rename or reschedule a meeting but
  cannot edit its agenda page, the meeting still saves and you are told the
  page wasn't updated.
  The **Meetings** button in the left rail opens the workspace meetings
  calendar, with a **List | Calendar** switch in the page header. The calendar
  has two views, chosen with the **Month | Week** pills: **Month** is a grid of
  chips per day; **Week** is laid out like Outlook, with the seven days
  (Monday first) side by side and a 24-hour axis down the left. Timed meetings
  are blocks placed at their start time and as tall as their duration (a meeting
  with no duration counts as an hour), concurrent meetings sit side by side, a
  meeting that runs past midnight continues on the next day, and meetings
  without a start time sit in an **All day** strip above the grid. A red line
  marks the current time, and the grid opens scrolled to about an hour before it
  (or to 8:00 in another week). The arrows move by a month or a week, **Today**
  jumps back, and the search plus the **Filters** sheet (type, project, show
  archived) apply to both views. Click a meeting to open it. Times follow your saved time zone.
  On a phone both views show a day-by-day list instead of a grid.
  Files can be attached to a meeting from its page or from its edit page, the
  same way as on an issue (drop or pick files, with progress, cancel and retry;
  files save as you add them, not with the form's Save). The limits are the
  same as for issues: 25 MB per file, the same blocked file types and virus scan,
  and the workspace storage quota. A new meeting has no files until it is saved,
  because they belong to the saved meeting; the new-meeting page says so. Anyone who can see
  the meeting can open and download its files; people who can edit it (and the
  meeting is not archived) can add and delete files, including ones others
  added. Deleting a meeting file asks first.
- **Home** (workspace sidebar): your assigned issues, watching list, mentions
  and replies, active sprints per project, recently viewed items, starred
  projects and spaces, recent wiki updates, workspace activity and saved views
  (including ones teammates shared). The old Dashboard URL redirects here.
- **Project Overview** (project sidebar, the project's landing page): the
  active sprint with goal, days left, burndown, committed vs completed points
  and velocity; your work in the project ordered by priority with blocked
  flags; counts for triage, blocked and unassigned issues; the next release
  with progress; upcoming meetings; recent activity; and recent pages from
  linked wiki spaces. Set **Account → Profile → Project default page** to
  Board if you prefer landing on the board.
- **Project Releases** (project sidebar): every release with its state, date
  and done/total issue progress, linking to the filtered issues list.
- **Project Docs** (project sidebar, under Team): the wiki spaces linked to the
  project in **Project settings → Linked wiki spaces**, each with its page count
  and last update, plus the most recently updated pages across them. The item
  appears once at least one linked space is open to you. Recent pages also
  appear on the Overview.

## API, webhooks and automations

For owners who connect other tools (all under **Settings**, owners only):

- **API tokens**: mint a token with read-only or read-write scopes for this
  workspace only; it is shown once, is stored hashed, and revoking it in
  Settings takes effect immediately. Use it as
  `Authorization: Bearer agt_…` against `/api/v1/...` — projects, issues
  (including status transitions), sprints, search and read access to wiki
  pages. The full contract is generated at `/api/v1/openapi.json`; queries
  accept the same filters as the issues list plus JQL-lite text (see Search).
  A read-only token's write attempts are rejected.
- **Webhooks**: add an endpoint URL and pick events (issue created/updated/
  status changed, comment added, sprint completed, page published, meeting created). Deliveries
  are signed with HMAC-SHA256 (`X-Agile-Signature`), retried with backoff, and
  listed under Recent deliveries with status and attempts.
- **Automations**: no-code rules — a trigger (issue created, status changed,
  assigned, or due-date approaching on a daily scan), JSON conditions over
  issue fields, and actions (set status or a field including custom fields,
  assign, comment as the rule owner, or call a webhook). Rules run through the
  same validation as editing by hand, and automation changes never trigger
  further rules.

## Wiki

- A **space** groups pages and has its own access level (none, view, edit,
  admin). Owners can create spaces, change access and manage members.
- The page tree lives in the left sidebar on wide screens; below that, a
  **Pages** button opens it as a drawer. It supports nesting and
  drag-to-reorder within a space, keeps branches expanded per space, marks the
  page you are reading, and is keyboard-navigable (one tab stop, arrow keys to
  move and expand/collapse, Home/End, Enter to open). Pages have a 760px
  reading column with an outline rail and breadcrumbs.
- The editor autosaves drafts; **Publish** creates a new version. Publishing
  is Git-like: your draft merges three-way into the current page, so edits to
  different paragraphs combine automatically and only paragraphs edited on
  both sides become conflict blocks to resolve in the editor. Version
  history supports diff, publishing any older version, rolling back to the
  previous version, and publishing another editor's draft by merging it.
- Editing feels like the published page: the same 760px column and styles, a
  borderless title, and a single-row toolbar that stays pinned while you
  scroll. **Done** leaves the editor for the published page and the **…**
  menu holds Insert template, Save as template and Discard draft; the width
  button switches the editor to full width for this session only.
- The page header is one row on desktop: the title, then who edited the page,
  when (hover for the exact time), the view count, the version and a **Draft**
  chip when you have an unsaved draft, then the actions (full width, **Edit**,
  Watch with its count, Star and **…**). On a phone the title and actions share
  the first row and the details move to a second row. **Edit** is the only
  primary action; comments, history, print, copy link, move, duplicate,
  restrictions, owner, verification and archive/restore live under the **…**
  menu.
- Format with the toolbar (text styles, lists, links, images, tables) or the
  selection menu. Insert blocks with **+ Insert**, the `+` at the start of an
  empty line, or by typing `/` and picking a block — including **Panel**
  callouts (info, note, success, warning, error).
- **Diagrams**: a `mermaid` or `plantuml` code block shows the drawn diagram,
  with **Preview** / **Code** buttons in its header to switch to the source, in
  the editor and on the published page. A new, empty block opens as code.
- Comments can be attached to selected text (anchored inline comments) or to
  the page, with replies and resolve. Linking to an issue from a page shows it
  under the page's **Related issues** and shows the page under **Mentioned in**
  on the issue.
- Templates, starred spaces and archive/restore are available from the space
  and page menus.
- **Page links**: type `[[`, press Ctrl/⌘+K inside the editor, or use
  **+ Insert → Page link** to link another page. The link always shows the
  target's current title (renames and moves keep it valid); a page you cannot
  open shows a neutral "Restricted page" instead of its title. The linked page
  lists its sources under **Linked from**.
- **Macros**: **+ Insert** also offers a **table of contents** (built from the
  page's headings, with working anchor links) and a **child pages** list
  (direct children, in tree order, only pages you can open). Both stay current
  when the page or the tree changes.
- **Labels**: open the **Labels** section at the bottom of a page and type a
  label to tag it (up to 20 labels, lowercase, 50 characters each). Click a label, or open **Labels** on the space
  overview, to browse the space's labels and the pages that carry them. Only
  pages you can open are counted or listed.
- **Starred pages**: the star button next to Watch on a page saves it to your
  starred list, shown with starred spaces on the wiki home.
- **Issue chips**: insert a live link to an issue with `/` or the toolbar
  (search by key or title); it shows the current title and status, and turns
  muted when the issue is deleted or out of reach. Pasting a bare URL into a
  page turns it into a link card with the page's title and description.
- **Page restrictions**: from the page menu, space admins can stop a page
  inheriting the space's access and grant view/edit to specific people;
  reactions, view counts for editors and a print view (`…/print`) are on the
  page menu too.

## To-do list

Each workspace has a to-do list that only you can see. Open it with the
**To-do** entry in the left rail, under Home.

- Type in the box at the top and choose **Add**. You can use bold, italic,
  strikethrough, inline code, links, lists, quotes, code blocks and issue chips.
  Headings, tables, checklists and images are not available. An item can hold up
  to 5,000 characters.
- Open items are listed newest first, each with the date and time it was
  created. Use the check button to mark one done; it moves to the collapsed
  **Done** section, where the undo button marks it undone again.
- Hover over an item (on a phone, tap it) to show its buttons: the check marks
  it done, the pencil edits it and the bin deletes it. Items added from the app
  (an issue, page or comment) also get a link icon that opens their source, and
  their text shows the link as plain text; links you type yourself stay inline
  and clickable. Deleting an item never changes anything it links to.

### Add something as a to-do

**Add to to-do** creates an item in one click. Use the button in an issue or
wiki page header, or the menu of an issue comment or wiki page comment. The
item starts with a short message in your language and a link back, and you can
rewrite it: choose **Edit** on the confirmation message.

Each thing has at most one open to-do. Adding it again shows the one you
already have; once that is done, adding it again creates a new one.

If an issue, page or comment is deleted, or you lose access to it, the to-do
made from it is hidden. Links you type yourself stay in your text, and the page
they point to checks your access as usual.

## My day

**My day** (in the rail) is your plan for one day. Search for an issue, wiki page or comment to add it, or use **Add to my day** from its menu. Invited meetings appear by themselves.

- **Start** and **End** time your work; several timers can run at once. A timer keeps running if you close the browser, and shows on the next day if it passes midnight. Only 12 hours of one session are counted; correct a flagged session with the pencil.
- Tick an item when it is done. Items left unfinished yesterday can be moved into today.
- The daily report on the same page shows totals and downloads as CSV.
- The **Range report** on the **Reports** tab does the same for any two dates, for yourself or anyone who uses My day, with the time per source. Other people's hidden items and meetings are left out. Press **Run report** after changing the dates or the person; the CSV holds what is on screen.
- **See team’s day** at the top opens the Team view.
- Each item’s **⋯** menu holds its note, sessions, hiding, order and removal.
- Everyone in the workspace can see what is in your day, titles included. Use **Hide from others** on an item or meeting to keep it private.

## Team view

**Team** (in the rail) shows what everyone who uses My day is working on, one day at a time.

- Each person has a 24-hour line in your timezone, with their timers and timed meetings. ▶ marks a running timer. Hover, focus or tap a block for its details and link.
- When more than three things overlap, **+N more** expands the row.
- The number beside a name is the clock time covered so far: overlaps count once and future meetings are left out.
- Below the graph is each person's plan, running items first.
- Hidden items and meetings do not appear, not even your own.

## Search and shortcuts

The search page and the `⌘K` palette find issues and pages by the words they
contain. Typing a full issue key (`ENG-42`) jumps straight to that issue.
Filter by project, space, type, status and assignee; wiki pages you cannot
access are never shown. The palette also offers jump actions for projects,
spaces and boards.

The query box also understands **JQL-lite** filters mixed with plain words:
`key:ENG-42`, `assignee:me` (or a member's name), `status:done`, `priority:high`,
`category:doing`, `label:urgent`, `sprint:active` (or a sprint name),
`type:bug`, `release:` and `component:` by name, `parent:` by key or epic
title, `due:overdue` (also `today`, `week`, `none` or a date), and
`field_<field key>:<value>` for custom fields — for example
`type:bug category:doing assignee:me login`. Words that are not recognized
filters fall back to full-text search. Values with spaces can be quoted, like
`label:"needs review"`.

The search box on a project's **Issues list** understands the same filters; the
**(?)** button beside it shows examples. Plain text filters as you type, and a
query with `key:value` applies when you press Enter. It combines with the
**Filters** sheet (both must match). Note that:

- An unknown key or malformed value (`foo:bar`, `due:soon`) is searched as text;
  a known key with a name that does not exist (`status:nope`) matches nothing.
- Repeating `label:` requires all of those labels (the sheet matches any).
- `ENG-42` alone is a text search that also finds `ENG-420`; `key:ENG-42` is exact.
- `type:` needs the exact type key. Quotes do not turn a filter back into text.
- In a baseline, `assignee:me` keeps meaning the person who created it.

The Board and Backlog search boxes match text only.

## Notifications and settings

The bell shows unread notifications and links to the inbox; mentions,
assignments, replies and status changes generate notifications. Under
**Account → Notifications** you choose which events arrive in-app and by
email, set a daily digest (batched once a day at 08:00 in your timezone).
Under **Settings** (owners only) you rename the workspace, pick its icon (one of the
preset glyphs, or **Use initials**; it is the tile at the top of the rail) and manage members,
invites and storage; other members see the workspace name and icon but cannot edit them.
**Account → Profile** holds your name and avatar. See
[`notifications.md`](notifications.md) for exactly what triggers a
notification and how the bell stays up to date.

Project settings cover the project key/name, members and roles, custom
fields, releases and components; project leads can administer their project,
while workspace settings stay owner-only.

A **system admin** runs the instance from ten `/admin` sections — Overview,
Users, Workspaces, Activity, Health, Audit, Announcements, Image processing, Video processing and Virus scanning — and can create new workspaces
with an owner invite. Overview lists what needs attention (service failures,
failed jobs, stale API tokens, dormant accounts) above the main totals, service
status and recent admin actions. Under "Your workspaces" they see only workspaces they
actually belong to, with the same member or owner rights as anyone else
there. There they can deactivate/reactivate users, revoke sessions, reset 2FA
(which disables it so the user re-enrolls), archive/restore workspaces, set
attachment quotas, publish banner messages and set per-context image policies (whether uploaded images are compressed or resized on the server for issues, comments, wiki pages and project icons — off by default, so uploads are stored exactly as sent unless an admin turns a policy on) and per-context upload limits (max file size and max files per issue, comment or wiki page; project icons have their own size limit, up to 5 MB). Announcements are `info`,
`warning` or `maintenance`, are a single line of text, can have an end time (a preset length, or a date from the calendar and a 24-hour time, in your local time), appear only to signed-in
users and cannot be dismissed. When several are live, arrows in the banner switch
between them, newest first.

Admin roles and 2FA are server-only: `cli.js promote-admin`,
`cli.js demote-admin` and `cli.js setup-admin-2fa --email <address> [--reset true]`.
A system admin can sign in with just the emailed code; if
they have enabled 2FA (in Account → Security, or pre-enrolled by the operator
with `setup-admin-2fa`), they also enter an authenticator or recovery code. A
system admin cannot demote the last admin.

## Installing the app on your device

You can add the workspace to your computer, phone or tablet so it opens in
its own window with its own icon, like any other app. This is optional. The
website works the same either way, and an installed copy is not a separate
account or a separate set of data.

**What you get**

- An **Agile** icon on your desktop, dock, taskbar or home screen.
- A clean window without browser tabs or an address bar.
- The same sign-in, the same workspaces and the same data you see in the
  browser.
- Updates arrive on their own. You never download or update anything by hand.

**What to expect**

- You still need an internet connection. Your issues and wiki live on the
  server, and nothing from your workspace is saved on your device for offline
  use. If your connection drops, the app shows a short "You're offline" page
  with a **Try again** button, and you can carry on once you are back online.
- Installing does not change your security. You still sign in with the emailed
  code, and two-factor authentication if it is on. Use **Account → Security**
  to sign out other devices at any time.

**How to install**

| Where you are                           | Steps                                                                                                                                                                                                                                                           |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome or Edge on Windows, Mac or Linux | Open the workspace and click the **Install** icon at the right end of the address bar, then choose **Install**. If you do not see the icon, open the browser menu (⋮) and look for **Install Agile** (Chrome) or **Apps → Install this site as an app** (Edge). |
| Chrome on Android                       | Open the browser menu (⋮) and choose **Install app** (or **Add to Home screen**), then confirm.                                                                                                                                                                 |
| Safari on iPhone or iPad                | Tap the **Share** button, scroll down and choose **Add to Home Screen**, then tap **Add**. This only works in Safari, not in other browsers' in-app views.                                                                                                      |
| Safari on Mac (version 17 or later)     | Open the **File** menu and choose **Add to Dock**.                                                                                                                                                                                                              |

After installing, open the app from its icon. To remove it, uninstall it the
way you would any other app (on a computer, open the installed app, click the
⋮ or menu in its window and choose **Uninstall**; on a phone, press and hold
the icon and choose **Remove**).

If you cannot find the install option, see the questions below. Your
workspace needs to be opened over `https://`, and some managed work devices
turn installing off.

## Common questions

- **I didn't get a code.** Check spam, wait for the resend cooldown, then use
  Resend. If 2FA is enabled you will need a second step after the code.
- **A save says the item changed.** Someone edited it after you started.
  Reload or compare the draft; the app keeps your text rather than silently
  overwriting.
- **An upload failed.** Retry it from the progress row, or re-drop the file.
  Files over 25 MB and executable extensions are rejected.
- **I cannot find the Install option.** Make sure you opened the workspace at
  its normal `https://` address in a current version of Chrome, Edge or
  Safari, and that you are not in a private or incognito window. If it is
  still missing, your organisation may block installing apps; the website
  works fine in the browser instead.
- **The installed app says I am offline.** Check your Wi-Fi or mobile data and
  press **Try again**. The app cannot show workspace content without a
  connection.
- **The installed app looks out of date.** Close it completely and open it
  again. New versions are picked up the next time it starts.
- **A page or space is missing.** Access is filtered by workspace membership
  and space access; ask an owner if you need access.

## Project icons

A workspace owner or project lead can set an icon under **Project settings → Icon**: pick a built-in icon, or upload a PNG, JPG or WebP image up to the size limit system admins set for project icons (256 KB by default). **Remove icon** returns the project to its initials tile. A built-in icon can also be chosen when creating a project.
