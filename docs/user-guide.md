# User guide

Welcome! This guide is for anyone using Agile day to day. You don't need a technical background — just an invite to a workspace.

> **New here?** Start with [Getting access](#getting-access) and [Finding your way around](#finding-your-way-around). If you bump into an unfamiliar word, the [glossary](glossary.md) has plain-language definitions.

## In this guide

- [Illustrated quick-start tutorial](#illustrated-quick-start-tutorial)
- [Who can do what](#who-can-do-what)
- [Getting access](#getting-access)
- [Signing in and staying secure](#signing-in-and-staying-secure)
- [Finding your way around](#finding-your-way-around)
- [Managing members (owners)](#managing-members-owners)
- [System administration](#system-administration)
- [Working with tickets](#working-with-tickets)
- [AI help (optional)](#ai-help-optional)
- [Language](#language)
- [Theme](#theme)
- [Boards, backlog, and sprints](#boards-backlog-and-sprints)
- [Statuses, types, and custom fields](#statuses-types-and-custom-fields)
- [Releases, components, roadmap, and reports](#releases-components-roadmap-and-reports)
- [API, webhooks, and automations](#api-webhooks-and-automations)
- [Wiki](#wiki)
- [Your to-do list](#your-to-do-list)
- [Day plan and the team view](#day-plan-and-the-team-view)
- [Feedback](#feedback)
- [Search and shortcuts](#search-and-shortcuts)
- [Notifications and settings](#notifications-and-settings)
- [Install the app on your device](#install-the-app-on-your-device)
- [Common questions](#common-questions)

<!-- TUTORIAL:START -->
<!-- TUTORIAL:END -->

## Who can do what

Agile uses three roles. What you can see and do depends on your role.

| Role | What it means | What they can usually do |
| --- | --- | --- |
| **Member** | Someone invited to a workspace. | View projects in the workspace, create and edit tickets, comment, run sprints, and use the wiki (based on each space's access). |
| **Owner** | A member with extra workspace rights. | Everything a member can do, plus manage members, invites, storage, and workspace settings, and create wiki spaces and set access. |
| **System admin** | The person who runs the whole installation. | Use **System admin** to manage users, workspaces, health, audit logs, announcements, and instance settings (image/video processing, virus scanning, reaction emojis). This role does **not** give access to workspace content — system admins hold no workspace membership at all, so use a member account to open a workspace. |

**Good to know:** If something is missing or read-only, it's usually about your role or wiki space access. A workspace owner can help.

### Project-level access

Projects can also have their own access list:

- **Open project (default):** every workspace member can access it.
- **Restricted project:** only listed people can access it. A lead turns this on with the **Restricted project** switch.

Listing someone gives them a role; it does not restrict the project. Removing members never reopens a restricted project.

Project roles:

| Project role | What they can do |
| --- | --- |
| **Lead** | Administer the project (settings, members, fields, releases/components). |
| **Member** | Work on tickets as usual. |
| **Viewer** | Look around, but can't change anything. |

If someone leaves or is removed from the workspace, their project, space and page access there is deleted and their open tickets become unassigned.

Workspace owners are always project leads. Project leads manage the list in **Project settings → Project members**. If you're not listed on a restricted project, it won't appear for you.

## Getting access

Agile is **invitation-only** — there's no public sign-up.

1. A workspace owner sends you an email invite.
2. Open the invite link and confirm the prefilled email address.
3. Choose your name and accept.

If you already have an account, the invite page asks you to sign in first. The invite link alone only creates new accounts.

## Signing in and staying secure

### Sign in

1. Go to `/login` and enter your invited email address.
2. Check your email for a **six-digit code** (or use the magic link).
3. Enter the code. Codes expire after 10 minutes and allow five attempts.
4. If two-factor authentication (2FA) is on, enter the code from your authenticator app, or a recovery code.

> **Tip:** Didn't get the code? Wait for the cooldown, then use **Resend**. Unknown email addresses get the same response on purpose — the app doesn't reveal who has an account.

### After sign-in

Agile tries to bring you back to where you left off (your last project or workspace). If you belong to only one workspace, you'll go straight there. To switch, open the workspace name at the top of the rail and choose **All workspaces**.

### Keep your account secure

In **Account → Security** you can:

- Turn on two-factor authentication (2FA)
- Regenerate recovery codes
- Review active sessions and sign out other devices
- Turn off 2FA (you'll need a fresh code)

Sessions show when they were created and mark the current device. In **Account → Workspaces** you can see the workspaces you belong to and leave one (with confirmation).

## Managing members (owners)

Open **Settings → Members** to manage people, and **Settings → Invites** to add them.

- **Invite:** enter one or more email addresses and choose **Member** or **Owner**. You can resend or revoke a pending invite. An expired or revoked invite can't be resent; send a new one. A system admin's email can't be invited; that person needs a separate account with a different email.
- **Change a role:** make a member an owner, or an owner a member. A workspace always keeps at least one owner.
- **Remove someone:** they lose access to this workspace and are signed out everywhere, including their other workspaces.
- **Leave:** you can leave a workspace yourself unless you are its last owner.

Only a system admin can deactivate an account or reset two-factor authentication.

## System administration

This section is for system admins. Open **System admin** to run the installation. A system admin can't open any workspace, so keep a separate account for everyday work.

- **Workspaces:** select **New workspace** and enter its name and its owner's name and email. The setup link is sent only to that email. If it doesn't arrive, choose **Resend email** from the workspace's menu. You can also set an attachment quota, and archive or restore a workspace.
- **Owners:** the list shows who runs each workspace and warns when a workspace has **No active owner**. To appoint one, choose **Set owner** from the workspace's menu and enter an email; add a name to create a new account.
- **Users:** deactivate or reactivate accounts, sign people out and reset two-factor authentication.
- **Announcements:** publish a banner for everyone.
- **Settings:** image and video processing, virus scanning and each project's reaction emojis.
- **Health** and **Audit log:** check the installation and see who did what.

## Theme

Choose **Light**, **Dark** or **System** in **Account → Profile** (the change applies immediately); signed-out visitors can use the theme selector in the header. **System** follows your device setting. Printing always uses the light theme.

## Finding your way around

The app is organized around a left rail, an optional sidebar, and the main page.

### The left rail

- **Workspace menu** (top): switch workspaces or open **All workspaces**.
- **Home**, **Day plan** and **To-do**: your personal views, day plan and private task list.
- **Workspace**: Meetings, Team, Reports, Wiki.
- **Projects**: your project list (select **Projects** to see them all).
- **Bottom**: Settings, your account, and **System admin** (admins only).

The rail highlights where you are. The second sidebar changes based on the area you're in.

### Helpful navigation details

- **Home** shows views like Assigned to me, Watching, Mentions and replies, Active sprints, Recent, Starred, Activity, and Saved views.
- **Reports** groups reports by Flow, Team, and Plan.
- **Notifications** has filters (All, Unread, Mentions, Snoozed, Archived) and keeps the selected filter in the URL.
- **Inside a project**, the sidebar includes Overview, Work (Board, Backlog, Tickets, Triage), Plan (Epics, Sprints, Roadmap, Releases, Calendar), Team (Meetings, Docs), Insights (Reports, Baselines), and Project settings.
- **Docs** appears only when a wiki space is linked to the project.
- **Triage** appears only when enabled for the project. Anyone who can edit tickets can accept or snooze an item. **Decline** and **Merge** archive the ticket, so only its reporter, a project lead or a workspace owner can use them.

You can resize sidebars by dragging their edge (width is remembered in your browser). Double-click an edge to reset it.

### The top bar

The top bar gives you breadcrumbs, search (`⌘K` / `Ctrl+K`), **+ Create**, notifications, and your account menu.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `C` | Create an ticket |
| `/` or `⌘K` / `Ctrl+K` | Search |
| `G` then `O` | Overview |
| `G` then `B` | Board |
| `G` then `I` | Tickets |
| `G` then `W` | Wiki |
| `G` then `H` | Home |
| `G` then `E` | Epics |
| `G` then `S` | Sprints |
| `G` then `R` | Roadmap |
| `G` then `N` | Notifications |
| `E` | Edit ticket description (on an ticket) |
| `M` | Write a comment (on an ticket) |
| `?` | Show shortcuts |
| `Esc` | Close a dialog or panel |

Shortcuts are ignored while you're typing in a field. In the wiki editor, `/` opens the block menu instead of search.

## Working with tickets

Tickets are the heart of Agile — tasks, bugs, stories, and more.

### Create an ticket

You can create an ticket from the top bar, a project page, the board's **+ Create** button, or by pressing `C`.

The create form asks for the basics (project, type, summary, description, assignee, priority, sprint, due date) and any required custom fields. You can fill in the rest on the ticket page.

**Tips:**
- Press `Enter` in the summary (or `Ctrl/Cmd+Enter` anywhere) to create.
- **Quick create** (under the ticket list) is great for fast entry: type a title and press `Enter`. Use **More options** to open the full form with the title prefilled.

### Descriptions

Descriptions use rich text: headings, lists, task lists, quotes, code, tables, links, and images.

- Paste or drop images to attach them.
- Draft edits are kept locally until you press **Save**.
- If someone else changed the description first, Agile warns you instead of overwriting their work.

### Ticket fields

On the right side of an ticket you can edit fields like status, assignee, priority, type, sprint, release, component, estimate, labels, due date, parent, watchers, and any project custom fields. Most inline changes save right away.

### Attachments

- Drop files anywhere on the ticket page, or use the **Attachments** section.
- Uploads show progress and can be retried or cancelled if something goes wrong.
- Image attachments show a preview.

### Comments

Comments support:

- One level of replies
- `@mentions` (mentioned people are notified and added as watchers)
- Reactions
- File attachments
- Light formatting (bold, italic, links, lists, quotes, code) and inline images

**Handy comment behavior:**
- `Ctrl/Cmd+Enter` submits.
- `M` opens the comment box (when you're not typing elsewhere).
- Newest threads appear first; long threads can be expanded/collapsed.
- Each comment has a permalink you can copy and share.

**Keeping a discussion easy to read:**

- **Close a thread** when it is finished (**More actions → Close thread**). It leaves the list, and one **"N threads closed"** line at the end brings it back, showing who closed it and when.
- **Reopen thread** puts it back. Replying to a closed thread also reopens it.
- **Pin as summary** keeps one thread, such as the decision, at the top of the discussion, showing who pinned it. Pinning another thread moves the pin, and **Unpin** puts the thread back in the list.
- Closing a pinned thread unpins it. Reopen a closed thread before pinning it.
- You can close and reopen your own threads. Closing other people's threads and pinning are open to every member except project viewers.
- Only the first comment of a thread can be closed or pinned. The **Activity** tab records each close, reopen, pin and unpin.

### Links, watchers, and subtasks

- **Links** connect related work (blocks / is blocked by / relates to / duplicates). Blocked tickets show a badge.
- **Watchers** get notified about changes. Use the eye button to watch/unwatch, or manage watchers from the watcher list.
- **Subtasks** inherit their parent's sprint unless you choose another.

Deleting an ticket is a soft delete (it's removed from normal views, but history is kept).

### Quick view (side panel)

Clicking an ticket card or row opens it in a side panel so you can keep your place. The URL updates, so Back/Forward works and the link is shareable. Use `Ctrl/Cmd+click` (or middle-click) to open the full ticket page in a new tab.

## AI help (optional)

A workspace can connect its own OpenAI-compatible AI server (for example OpenAI, OpenRouter, vLLM, LM Studio, or Ollama). This is optional and off by default.

### For workspace owners: connect an AI server

Go to **Settings → AI** and enter:

- **Base URL** (for example `https://api.openai.com/v1`)
- **Model** name
- **API key** (if your server needs one)

Then use **Save changes**, **Test connection**, and turn **Enabled** on.

Saved keys are masked. Leave the key field empty to keep the current key, or remove it explicitly.

### For members: draft an ticket description

On an ticket, open the description editor (pencil button, double-click the description, or press `E`) and choose the **AI draft** (sparkle) button.

You can add an optional instruction like “focus on steps to reproduce”, then generate a draft. You can **Insert below**, **Replace description**, or **Discard**. Nothing is saved until you click **Save**.

**Privacy note:** When you use AI features, the relevant ticket/page content is sent to the workspace's configured AI server.

## Language

Agile supports **English** and **Japanese**.

- **Signed in:** go to **Account → Profile** and choose your language.
- **Signed out:** use the language links on the sign-in page.

The interface, dates, emails, and supported messages follow your language. Content people write (tickets, comments, pages, labels, names) is never auto-translated.

## Boards, backlog, and sprints

### Board

The board shows the active sprint in status columns (for example To do, In progress, Done).

- Drag cards by the grip handle to change status or order.
- **Nothing is saved until you press Submit.** Unsaved moves are clearly marked, and you can undo/discard.
- If some moves can't be saved (permissions, workflow rules, blockers, stale data), Agile keeps them marked with a reason.
- Filters help you focus (assignee, label, type, epic, blocked, and more).

### Tickets list

The tickets list is great for scanning and bulk work.

- Sort and group (status, assignee, epic, release, component).
- Show/hide columns.
- Save and reuse views (including shared views, if enabled).
- Use bulk actions to update several tickets at once.

### Backlog and sprints

- **Backlog**: prioritize work and move tickets into/out of sprints.
- **Sprints**: create, start, and complete sprints (one active sprint per project).
- When completing a sprint, you can move unfinished work to the backlog or another sprint.
- Sprint reports include progress, burndown, scope changes, and velocity/cumulative flow charts.

## Statuses, types, and custom fields

Workspaces can adapt Agile to their process (without code changes).

- **Statuses** (**Settings → Statuses**, owners): rename, recolor, reorder, add, or archive statuses. Each status belongs to a category (To do / In progress / Done).
- **Ticket types** (**Settings → Ticket types**, owners): configure type names/colors and parent rules (for example subtasks must have a parent).
- **Custom fields** (**Project settings → Custom fields**, project leads): add text, number, select, user, date, or checkbox fields. Required fields are enforced in forms.

## Releases, components, roadmap, and reports

### Releases and components

Project leads can manage:

- **Releases** (planned → active → released, or archived) with dates
- **Components** (product areas, optionally with a lead)

You can assign both to tickets and use them in filters/grouping.

### Roadmap

The roadmap is a timeline view for planning.

- See epics/tickets/subtasks in a tree with progress counts.
- Zoom by weeks/months/quarters and jump to today.
- Drag bars or edges to reschedule (with dependency-aware shifts when needed).
- Create or link work directly from the timeline.

### Calendar

The calendar shows dated tickets on a month view (with filters). Click an item to open the ticket. (Date editing is done from the roadmap/ticket fields.)

### Meetings

Meetings help teams track agendas, outcomes, and action items.

- Meetings can include time, duration, location/video link, type, and attendees.
- A meeting can create/link an agenda wiki page.
- Action items can be assigned, dated, reordered, and converted into tickets.
- The meetings calendar supports month/week views and respects your saved time zone.

### Reports and home/project overview

- **Reports** provide flow/team/plan insights (aging, cycle/lead time, throughput, workload, sprint commitment, and more).
- **Home** gives you a personal dashboard (assigned work, watching, mentions, recent items, active sprints, etc.).
- **Project overview** summarizes sprint progress, your work, risks (blocked/unassigned/triage), and recent activity/docs.

## API, webhooks, and automations

Workspace owners can connect Agile to other tools in **Settings**.

### API tokens

- Create read or read+write tokens (scoped to one workspace).
- Tokens are shown once and can be revoked immediately.
- Use them with `Authorization: Bearer agt_...` against `/api/v1/...`.

### Webhooks

- Send signed webhook events (ticket, comment, sprint, page, meeting events) to your endpoint.
- Deliveries are signed (HMAC-SHA256), retried with backoff, and visible in delivery history.

### Automations

Automations let you build no-code rules: **trigger + conditions + actions**.

Examples of actions include setting fields/status, assigning, commenting, creating tickets, linking tickets, notifying in app, sending chat messages, and calling webhooks.

Rules run with the selected actor's permissions and are designed to be safe (automation changes don't trigger more automation loops).

## Wiki

The wiki is your team's shared knowledge base.

### Spaces and pages

- **Spaces** group pages and have access levels (none/view/edit/admin).
- **Pages** support rich content, nesting, templates, attachments, comments, reactions, and version history.

### Editing and publishing

- Drafts autosave.
- **Publish** creates a new version.
- Publishing uses conflict-aware merging, so unrelated edits can combine safely.
- You can review history and restore older versions.

### Helpful wiki features

- `[[` page links (kept up to date when titles change)
- Table of contents and child-pages macros
- Live ticket chips (`#` / ticket picker)
- Diagrams (Mermaid/PlantUML/Draw.io depending on setup)
- Page labels, stars, print view, and page-level restrictions

### Page comments

Comments under a page work like [ticket comments](#comments): you can close and reopen threads, and pin one as the page's summary. Two things differ:

- You can close and reopen your own threads. Closing other people's threads and pinning are for space admins.
- A page has no activity list. The "Closed by" and "Pinned by" lines show who did it.

If a closed thread is attached to text on the page, select the highlighted text to open it.

## Your to-do list

Each workspace has a **private to-do list** just for you (open it from the rail).

- Add items quickly from the top input.
- Mark items done/undone, edit, or delete.
- Add tickets/pages/comments to your to-do list from their menus.
- To-do items created from app objects include a link back to the source (when you still have access).

## Day plan and the team view

### Day plan

Open **Day plan** from the left rail. The first time, a notice explains who can see your entries: everyone in the workspace, unless you hide an item.

**Day plan** helps you plan a single day.

- Add tickets, wiki pages, or comments (and see invited meetings).
- Start/end timers to track time (timers keep running on the server).
- Add notes, review sessions, and carry unfinished items forward.
- View a daily report and export CSV.
- Use **Hide from others** for items you want to keep private.

### Team view

Open **Team** from the left rail.

**Team view** shows a day timeline for people who use Day plan.

- See blocks for timed work/meetings in your saved time zone.
- Running timers are marked.
- Hidden items are never shown to others.

## Feedback

Open the menu on your avatar and choose **Feedback** to report a bug or suggest a feature for the app. The board is shared by everyone who can sign in, so do not put private or confidential data in text or photos.

- **Post:** choose **New post**, pick Bug or Feature, and write a title and a description. Text is plain; web links become clickable.
- **Photos:** use **Add photo** on a post or a reply (JPEG, PNG, WebP or GIF). Your administrator sets how many and how large.
- **Vote and reply:** each person has one upvote per post. Select it again to remove it.
- **Find:** filter by type and status, and sort by most votes or newest.
- **Delete:** you can delete your own posts and replies. System admins can delete any, and set a post to Open, Planned, Done or Declined.

## Search and shortcuts

### Search

- Use the search page or `⌘K` / `Ctrl+K` command palette.
- Typing a full ticket key like `ENG-42` jumps directly to the ticket. Part of a key (`ENG`, `ENG-4` or `42`) is not matched against keys in global search or project ticket lists.
- Search supports plain text and JQL-lite filters (for example `assignee:me status:done type:bug`).

### Tips

- Use quotes for values with spaces, e.g. `label:"needs review"`.
- Saved filters/views can make common searches one click.

## Notifications and settings

### Notifications

The bell shows unread updates and opens your inbox. You can configure notification preferences in **Account → Notifications** (in-app/email behavior and digest options).

For details, see [Notifications](notifications.md).

### Account and workspace settings

- **Account → Profile:** name, avatar, language, theme.
- **Account → Security:** 2FA, sessions, linked sign-in methods (if enabled).
- **Workspace Settings (owners):** workspace name/icon, members, invites, storage, AI, webhooks, automations, and more.
- **Project settings (project leads):** project details, members/roles, custom fields, releases, components, and linked wiki spaces.

## Install the app on your device

Agile can be installed as an app (PWA) on desktop and mobile.

- You get an app icon and a cleaner window.
- It's the same account and the same data.
- You still need an internet connection (offline mode shows a friendly reconnect page).

See the install steps in the [Common questions](#common-questions) section below if you need platform-specific help.

## Common questions

### I didn't get a sign-in code

- Check spam/junk.
- Wait for the resend cooldown, then click **Resend**.
- If 2FA is enabled, you'll need the second step after the email code.

### A save says the item changed

Someone else edited it while you were working. Reload or compare your draft — Agile keeps your text instead of silently overwriting.

### An upload failed

Retry from the upload row or drop the file again. Files may be rejected because of size/type limits or workspace quota.

### I can't find the install option

- Make sure you're using a supported browser (Chrome/Edge/Safari).
- Use the normal `https://` site (not a private/incognito window).
- On iPhone/iPad, use Safari's **Share → Add to Home Screen**.

Some managed devices/browsers disable app installation.

### The installed app says I'm offline

Check your connection and press **Try again**. Agile needs a connection to load workspace data.

### The app looks out of date

Close it completely and open it again. Updates are picked up on the next start.

### A page, project, or space is missing

Access depends on workspace membership and project/wiki permissions. Ask a workspace owner or project lead to confirm your access.

## Project icons

Project leads (and workspace owners) can set a project icon in **Project settings → Icon**. Choose a built-in icon or upload a PNG/JPG/WebP image (within the configured size limit). You can remove it anytime to go back to initials.
