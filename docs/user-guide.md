# User guide

Welcome! This guide is for anyone using Agile day to day. You don't need a technical background — just an invite to a workspace.

> **New here?** Start with [Getting access](#getting-access-and-signing-in) and [Finding your way around](#finding-your-way-around). If you bump into an unfamiliar word, the [glossary](glossary.md) has plain-language definitions.

## In this guide

- [Illustrated quick-start tutorial (by role)](#illustrated-quick-start-tutorial-by-role)
- [Roles and permissions](#roles-and-permissions)
- [Getting access and signing in](#getting-access-and-signing-in)
- [Finding your way around](#finding-your-way-around)
- [Working with tickets](#working-with-tickets)
- [Boards, backlog and sprints](#boards-backlog-and-sprints)
- [Workspace configuration (owners)](#workspace-configuration-owners)
- [Project configuration (leads)](#project-configuration-leads)
- [Reports and meetings](#reports-and-meetings)
- [Wiki](#wiki)
- [AI help (optional)](#ai-help-optional)
- [Personal planning](#personal-planning)
- [Private notes](#private-notes)
- [Feedback, language and installation](#feedback-language-and-installation)
- [Screenshots](#screenshots)
- [Common questions](#common-questions)

<!-- TUTORIAL:START -->
## Illustrated quick-start tutorial (by role)

Step through every area of Agile, from your first sign-in to system administration, with screenshots from the real sample workspace. A complete page map follows the chapters.

  - [0. Choose your path](#0-choose-your-path)
  - [1. Sign in with an email code](#1-sign-in-with-an-email-code)
  - [2. Accept an invitation (newcomers)](#2-accept-an-invitation-newcomers)
  - [3. Find your way around the workspace](#3-find-your-way-around-the-workspace)
  - [4. Create and find tickets](#4-create-and-find-tickets)
  - [5. Collaborate on a ticket](#5-collaborate-on-a-ticket)
  - [6. Plan work on the board and in sprints](#6-plan-work-on-the-board-and-in-sprints)
  - [7. Organize your day and notifications](#7-organize-your-day-and-notifications)
  - [8. Run meetings and action items](#8-run-meetings-and-action-items)
  - [9. Write and publish wiki pages](#9-write-and-publish-wiki-pages)
  - [10. Personal settings, feedback, and installation](#10-personal-settings-feedback-and-installation)
  - [11. Workspace settings (owners)](#11-workspace-settings-owners)
  - [12. Integrations, storage, and AI (owners)](#12-integrations-storage-and-ai-owners)
  - [13. Project settings (leads)](#13-project-settings-leads)
  - [14. System admin overview and health](#14-system-admin-overview-and-health)
  - [15. Users and workspaces (system admin)](#15-users-and-workspaces-system-admin)
  - [16. Audit, activity, and announcements (system admin)](#16-audit-activity-and-announcements-system-admin)
  - [17. Instance settings (system admin)](#17-instance-settings-system-admin)
  - [18. Workspace AI chat](#18-workspace-ai-chat)
  - [19. Private notes](#19-private-notes)

### 0. Choose your path

**For:** Everyone (including signed-out visitors)

1. **Signed-out visitor:** the landing page (/), docs (/docs, /docs/docker), component showcase (/showcase), and the sign-in pages are public; everything inside a workspace needs an invite and sign-in.
2. **Workspace member:** create and edit tickets, join wiki spaces, run sprints, manage your Day plan, notifications, and personal settings.
3. **Project lead:** a member with extra rights on one project — its settings, members, releases, and components.
4. **Workspace owner:** everything a member can do, plus workspace settings, members and invites, integrations, storage, and creating wiki spaces.
5. **System admin:** runs the whole installation from /admin (users, workspaces, health, audit logs, announcements, and instance settings), with no access to workspace content unless they also have a separate member account.
6. **Viewer (project role):** listed on a restricted project with read-only access; people with no project listing cannot see a restricted project at all.

![Agile landing page for signed-out visitors](screenshots/01-welcome.png)

*What you see and can do depends on your role: signed-out visitor, workspace member, project lead, workspace owner, or system admin.*

### 1. Sign in with an email code

**For:** Everyone (including signed-out visitors)

1. Open your workspace's Agile address, enter the email address you were invited with, and request a code (/login, /login/code).
2. Enter the six-digit code from the email. Codes are single-use and expire quickly.
3. If two-factor authentication is enabled, enter an authenticator code or a recovery code at /login/2fa.
4. A magic link from /auth/magic/<token> signs you in as an alternative; an expired or used link (/auth/magic/expired) asks you to request a new one.

![Sign-in screen asking for your workspace email address](screenshots/02-sign-in.png)

*Sign-in is invitation-only and passwordless: enter your email, then the six-digit code sent to your inbox.*

### 2. Accept an invitation (newcomers)

**For:** Workspace owner

1. Open the invite link (/invite/<token>) from your invitation email and choose your display name.
2. If you already have an account, sign in first and accept the invite from your account's workspaces page instead.
3. Already in another workspace? Use the account workspaces page (/account/workspaces) to switch between them.

![Invitation acceptance screen with name and workspace details](screenshots/03-invite.png)

*An invite link creates a new account; an existing account must sign in first before accepting.*

### 3. Find your way around the workspace

**For:** Workspace member

1. The workspace picker (/w) lists every workspace you belong to; /w/demo opens its overview, and /w/demo/projects lists its projects.
2. Open a project (/w/demo/p/DEMO) for its overview, board, backlog, tickets, triage, epics, sprints, roadmap, releases, project docs, calendar, reports, and baselines.
3. The top bar lets you switch language or theme, open notifications, and reach your account menu.
4. Workspace reports and the dashboard live at /w/demo/reports and /w/demo/dashboard; a teammate's profile is at /w/demo/people/<userId>.

![Workspace overview with the left navigation rail and project list](screenshots/04-workspace-home.png)

*The left rail keeps projects, search, the wiki, meetings, your Day plan, and notifications one click away.*

### 4. Create and find tickets

**For:** Workspace member

1. Open **Tickets** (/w/demo/p/DEMO/tickets) and press **Create ticket** (or **C**); enter a summary, type, and other fields, then save.
2. Filter by status, assignee, label, or free text; save a frequent filter as a saved view.
3. Open **Triage** (/w/demo/p/DEMO/triage) for incoming requests and **Epics** (/w/demo/p/DEMO/epics) for the hierarchy.
4. Use **Search** (/w/demo/search) with a key such as `DEMO-1`, keywords, or filters; results respect project and page permissions.

![Project tickets list with filters, status badges, and a create button](screenshots/05-ticket-list.png)

*The tickets list is the quickest place to scan, filter, and create work in a project.*

### 5. Collaborate on a ticket

**For:** Workspace member

1. Open a ticket by its key (/w/demo/tickets/DEMO-1) and edit status, assignee, priority, due date, estimate, labels, and custom fields.
2. Write a description or comment; type **@** to mention a teammate or **#** to reference another ticket.
3. Use the **⋯** menu to link, clone, watch, or archive; the activity trail records every change.

![Ticket detail view showing description, fields, activity, and comment box](screenshots/06-ticket-detail.png)

*Everything about one piece of work lives on its ticket page: fields, comments, links, watchers, and history.*

### 6. Plan work on the board and in sprints

**For:** Workspace member

1. **Board** (/w/demo/p/DEMO/board): drag cards between columns or change grouping and filters above the board.
2. **Backlog** (/w/demo/p/DEMO/backlog): order upcoming work and move tickets into the active sprint.
3. **Sprints** (/w/demo/p/DEMO/sprints): start a sprint, inspect a single sprint's burndown and scope (/w/demo/p/DEMO/sprints/<id>), and complete it with rollover.
4. Use **Roadmap** (/w/demo/p/DEMO/roadmap) for the timeline, **Releases** and **Project calendar** for dates, **Project docs** for linked pages, and **Baselines** to compare snapshots.

![Kanban board with status columns and draggable ticket cards](screenshots/07-board.png)

*Drag cards between columns to update status, or group the board by assignee, priority, or epic.*

### 7. Organize your day and notifications

**For:** Workspace member

1. **Day plan** (/w/demo/day-plan): add personal items, reorder, start a timer, and mark work done; open the **Team** tab (/w/demo/day-plan?view=team) to see teammates' focus.
2. **Notifications** (/w/demo/notifications): mark read, snooze, or archive mentions, assignments, and due reminders.

![Personal Day plan with planned work items and notes](screenshots/08-day-plan.png)

*Your Day plan collects assigned work so you can decide what to tackle first.*

### 8. Run meetings and action items

**For:** Workspace member

1. **Meetings** (/w/demo/meetings) lists upcoming and past meetings; the calendar view is at /w/demo/meetings/calendar.
2. Create a meeting (/w/demo/meetings/new) with a date, kind, agenda page, and attendees.
3. Open a meeting (/w/demo/meetings/<id>) to edit outcomes or convert action items into tickets, and use /w/demo/meetings/<id>/edit to change details.
4. **Places** (/w/demo/meetings/places) shows room bookings and finds free places; **People** (/w/demo/meetings/people) shows leave and availability.
4. Pick a **Place** when creating a meeting to book it, or type a one-off location. **Places** (/w/demo/meetings/places) shows one day with a column per place and finds places free at a given time. Owners manage the list in **Settings → Places**.
5. **Repeat** makes a new meeting daily, weekly or monthly, ending after a number of meetings or on a date (at most 104 meetings). Each one has its own outcomes and action items, and they share one agenda page. When editing, choose **This meeting only** or **This and following meetings**; **Archive this and following** in the ⋯ menu cancels the rest of a series. If a room is taken on any of the dates, the dates are listed and nothing is saved.
6. In **Calendar**, pick a person, or **My calendar**, to see their meetings and leave. **People** (/w/demo/meetings/people) compares up to 8 members' days side by side, and is where you add your own leave. While choosing a meeting time, attendees who are busy or on leave are marked; you can still save.

![Meetings list with date, kind, and linked project](screenshots/09-meetings.png)

*Meetings link an agenda wiki page and let you turn action items into tickets.*

### 9. Write and publish wiki pages

**For:** Workspace member

1. **Wiki** (/w/demo/wiki) and **All pages** (/w/demo/wiki/pages) show spaces and pages you can read; open a space at /w/demo/wiki/DOCS.
2. Use the space's **Pages** (/w/demo/wiki/DOCS/pages), **Review** (/w/demo/wiki/DOCS/review), and **Labels** (/w/demo/wiki/DOCS/labels) to organize and verify content.
3. Create a page, write in the editor (/w/demo/wiki/DOCS/<pageId>/edit), and **Publish**; use **⋯** for watchers, links, print, and version history (/w/demo/wiki/DOCS/<pageId>/history).
4. Space admins (owners) configure access and templates at /w/demo/wiki/DOCS/settings and /w/demo/wiki/DOCS/settings/templates/<templateId>/edit.

![Wiki page with title, formatted content, and page actions](screenshots/10-wiki-page.png)

*Wiki spaces hold team documentation; pages can reference tickets with #KEY chips.*

### 10. Personal settings, feedback, and installation

**For:** Everyone (including signed-out visitors)

1. **Profile** (/account/profile): update your name, avatar, time zone, language (English / 日本語), and theme (Light / Dark / System).
2. **Security** (/account/security): enable two-factor authentication, generate recovery codes, and manage active sessions.
3. **Notifications** (/account/notifications): choose email preferences and copy your personal calendar feed URL. The feed covers 30 days back and 12 months ahead; your calendar app decides how often it refreshes.
4. **Workspaces** (/account/workspaces): see and switch between workspaces; **Feedback** (/feedback) collects installation-wide ideas and bug reports. Use the install prompt to add Agile to your device's home screen.

![Account settings with profile, language, theme, and security options](screenshots/11-account.png)

*Your account settings hold your name, avatar, language, theme, 2FA, and calendar feed.*

### 11. Workspace settings (owners)

**For:** Workspace owner

1. **Settings → Members** (/w/demo/settings/members) and **Invites** (/w/demo/settings/invites): invite people, change roles, or remove members (removal revokes their grants and tokens).
2. **Statuses** (/w/demo/settings/statuses) and **Types** (/w/demo/settings/types): define the workflow categories and ticket hierarchy rules.
3. **Places** (/w/demo/settings/places): owners add, edit and archive bookable rooms; members see them read-only.
4. **Settings** (/w/demo/settings): workspace name, icon, and general options.

![Workspace members page with roles and invite controls](screenshots/12-workspace-members.png)

*Owners manage membership, invites, statuses, types, integrations, storage, and AI.*

### 12. Integrations, storage, and AI (owners)

**For:** Workspace owner

1. **API tokens** (/w/demo/settings/tokens): mint a read/write scoped token (shown once, expires after 90 days) and revoke it immediately when no longer needed.
2. **Webhooks** (/w/demo/settings/webhooks): subscribe to events, rotate the signing secret, ping, and inspect deliveries.
   - **Inbound endpoints** (same page) connect a git host. Open **Setup and recent deliveries** on an endpoint to see which events to enable and what happened to the last 20 deliveries. A delivery with a wrong secret is not listed; check your git host's own log for it.
   - Linked branches, commits and pull requests show in a ticket's **Development** panel. CI results are read from GitHub and GitLab. If something is linked to the wrong ticket, anyone who can edit the ticket can remove the link; later events will not add it back.
3. **Automations** (/w/demo/settings/automations): configure triggers, conditions, actions, and actor; review run history. Project leads can also use this page for rules on the projects they lead.
4. **Git** (/w/demo/settings/git) connects repositories for two-way sync, and **Workflows** (/w/demo/settings/workflows) defines which status transitions are allowed.
5. **Storage** (/w/demo/settings/storage) sets attachment quotas; **AI** (/w/demo/settings/ai) connects an optional AI server for drafting, summaries, and project chat.

![API token management page showing prefixes and scopes](screenshots/13-api-tokens.png)

*API tokens expire after 90 days; webhook secrets and automation actors are tied to their creator.*

### 13. Project settings (leads)

**For:** Project lead

1. Open **Project settings** (/w/demo/p/DEMO/settings). Settings are organised into tabs — General (name, key, lead), Members, Workflow (workflow per type, cycle automation, triage), Fields, Labels & components, Releases, Templates, Docs, and Danger zone (archive) — kept in the URL (`?tab=members`), so a tab can be linked and reloaded. Edit the name, key, lead, triage assignees, and archive state from the matching tab; leaving a tab with unsaved changes asks first.
2. List members and grant **lead**, **member**, or **viewer** roles; flip **Restricted project** to limit access to listed people.
3. Removing the last listed person does not reopen a restricted project; turn the switch off explicitly to open it.

![Project settings with members, restriction switch, and general options](screenshots/14-project-settings.png)

*A project lead controls the project's access and configuration without workspace-wide rights.*

### 14. System admin overview and health

**For:** System admin

1. Sign in with the system admin account and open **System admin** (/admin).
2. Check **Health** (/admin/health) for database, migrations, storage, and worker status.
3. System admins can view audit and activity data without reading workspace content; use a separate member account for workspace work.

![System admin dashboard with installation-wide sections](screenshots/15-admin-home.png)

*System admins have no workspace membership; /admin is a separate plane for operating the whole installation.*

### 15. Users and workspaces (system admin)

**For:** System admin

1. **Users** (/admin/users): deactivate or reactivate accounts, inspect 2FA status, and promote/demote system admins (admins hold no memberships).
2. **Workspaces** (/admin/workspaces): see all workspaces, archive state, and issue email-only owner setup invites.

![System admin user list with deactivation and 2FA status](screenshots/16-admin-users.png)

*Deactivation revokes sessions and API tokens; the last active system admin and self-deactivation are refused.*

### 16. Audit, activity, and announcements (system admin)

**For:** System admin

1. **Audit** (/admin/audit): review privileged actions such as promotions, deactivations, and token revocations.
2. **Activity** (/admin/activity): see installation activity summaries, stale tokens, and wiki/storage usage.
3. **Announcements** (/admin/announcements): post an installation-wide banner or notice.

![System admin audit log with actor, action, and timestamp](screenshots/17-admin-audit.png)

*Operational visibility across the installation, without reading tenant content.*

### 17. Instance settings (system admin)

**For:** System admin

1. **Images** (/admin/settings/images): configure image conversion and size limits.
2. **Video** (/admin/settings/video): configure server- or client-side compression policies.
3. **Virus scan** (/admin/settings/virus-scan): toggle ClamAV scanning, fail-closed behaviour, and timeout.
4. **Reactions** (/admin/settings/reactions): manage the emoji palette available across the installation.

![System admin instance settings for image processing](screenshots/18-admin-settings.png)

*Operator-level processing limits and policies shared by every workspace.*

### 18. Workspace AI chat

**For:** Workspace member

1. **AI chat** in the left rail opens `/w/demo/chat` with your chat history beside the conversation. The **project picker** lets you choose a project or **No project**; changing the choice starts a new chat. On project pages, the top bar's **Ask AI** (the cat icon) opens the same chat in a slide-over panel.
2. On a ticket page or the ticket side panel, **Ask AI** continues your last chat about that ticket and reads the ticket, its comments, parent, children, linked tickets and mentioning wiki pages that you can open. A context chip above the message box lists what is read and lets you remove items. A published wiki page works the same way with its page, open comments, child pages, linked pages and mentioned tickets.
3. Type `@` in the message box to attach up to five readable tickets or published wiki pages. Ask about blocked work, assignee load or a specific ticket key (for example DEMO-1); replies stream and can be stopped, copied, edited or regenerated.
4. **New chat** starts a fresh conversation. **History** lists your chats across the workspace, labelled by project, ticket or page; folders are shared across the workspace. Chats are private to their author and are deleted 90 days after the last message; up to 10 pinned chats stay regardless of age.

![Workspace AI chat with history beside the conversation and a project picker](screenshots/19-workspace-chat.png)

*When the workspace enables an AI server, members can chat from the full-screen workspace view or from an Ask AI panel on project, ticket and wiki pages.*

### 19. Private notes

**For:** Workspace member

1. **Notes** at the bottom of the rail opens `/notes`, your private notebook outside every workspace. Nobody else can see your notes.
2. The left column lists your notes in your own order with the title, the first few lines and the last updated date. Drag the grip on a row to reorder; the list saves the new order.
3. Create a note with **+**, type a title and write with the wiki formatting tools (headings, lists, tables, quotes, code blocks, links and panels). Uploads, diagrams, embeds and shared references are not available.
4. Press **Save** (or `⌘/Ctrl+Enter`) to store the note; an unsaved draft stays in this browser. Delete asks for confirmation and cannot be undone.

![Private notes with a drag-sorted list beside the editor](screenshots/20-notes.png)

*Keep personal notes outside workspaces, with wiki formatting but no uploads or sharing.*

### Complete page map (who can open each page)

| Page | Primary role | Explained in |
| --- | --- | --- |
| `/` | Everyone (including signed-out visitors) | [0. Choose your path](#0-choose-your-path) |
| `/docs` | Everyone (including signed-out visitors) | [0. Choose your path](#0-choose-your-path) |
| `/docs/docker` | Everyone (including signed-out visitors) | [0. Choose your path](#0-choose-your-path) |
| `/showcase` | Everyone (including signed-out visitors) | [0. Choose your path](#0-choose-your-path) |
| `/no-access` | Everyone (including signed-out visitors) | [0. Choose your path](#0-choose-your-path) |
| `/maintenance` | Everyone (including signed-out visitors) | [0. Choose your path](#0-choose-your-path) |
| `/500` | Everyone (including signed-out visitors) | [0. Choose your path](#0-choose-your-path) |
| `/docs/architecture` | Everyone (including signed-out visitors) | [0. Choose your path](#0-choose-your-path) |
| `/docs/cloudflare` | Everyone (including signed-out visitors) | [0. Choose your path](#0-choose-your-path) |
| `/docs/features` | Everyone (including signed-out visitors) | [0. Choose your path](#0-choose-your-path) |
| `/docs/glossary` | Everyone (including signed-out visitors) | [0. Choose your path](#0-choose-your-path) |
| `/docs/notifications` | Everyone (including signed-out visitors) | [0. Choose your path](#0-choose-your-path) |
| `/docs/runbook` | Everyone (including signed-out visitors) | [0. Choose your path](#0-choose-your-path) |
| `/docs/user-guide` | Everyone (including signed-out visitors) | [0. Choose your path](#0-choose-your-path) |
| `/login` | Everyone (including signed-out visitors) | [1. Sign in with an email code](#1-sign-in-with-an-email-code) |
| `/login/code?email=owner%40example.test` | Everyone (including signed-out visitors) | [1. Sign in with an email code](#1-sign-in-with-an-email-code) |
| `/login/2fa` | Everyone (including signed-out visitors) | [1. Sign in with an email code](#1-sign-in-with-an-email-code) |
| `/auth/magic/magic-demo-token` | Everyone (including signed-out visitors) | [1. Sign in with an email code](#1-sign-in-with-an-email-code) |
| `/auth/magic/expired` | Everyone (including signed-out visitors) | [1. Sign in with an email code](#1-sign-in-with-an-email-code) |
| `/invite/screenshot-invite-token` | Workspace owner | [2. Accept an invitation (newcomers)](#2-accept-an-invitation-newcomers) |
| `/account/workspaces` | Workspace owner | [2. Accept an invitation (newcomers)](#2-accept-an-invitation-newcomers) |
| `/w` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/projects` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/p/DEMO` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/dashboard` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/reports` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/p/DEMO/reports` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/people/00000000-0000-4000-8000-000000000002` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo?view=watching` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo?view=mentions` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo?view=sprints` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo?view=recent` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo?view=starred` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo?view=activity` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo?view=saved` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/p/DEMO?view=overview` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/reports?view=cycle` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/reports?view=time-in-status` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/reports?view=created-resolved` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/reports?view=throughput` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/reports?view=workload` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/reports?view=sprint-commitment` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/reports?view=estimate-accuracy` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/p/DEMO/reports?view=cycle` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/p/DEMO/reports?view=time-in-status` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/p/DEMO/reports?view=created-resolved` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/p/DEMO/reports?view=throughput` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/p/DEMO/reports?view=workload` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/p/DEMO/reports?view=sprint-commitment` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/p/DEMO/reports?view=estimate-accuracy` | Workspace member | [3. Find your way around the workspace](#3-find-your-way-around-the-workspace) |
| `/w/demo/p/DEMO/tickets` | Workspace member | [4. Create and find tickets](#4-create-and-find-tickets) |
| `/w/demo/p/DEMO/triage` | Workspace member | [4. Create and find tickets](#4-create-and-find-tickets) |
| `/w/demo/p/DEMO/epics` | Workspace member | [4. Create and find tickets](#4-create-and-find-tickets) |
| `/w/demo/search?q=DEMO-1` | Workspace member | [4. Create and find tickets](#4-create-and-find-tickets) |
| `/w/demo/tickets/DEMO-1` | Workspace member | [5. Collaborate on a ticket](#5-collaborate-on-a-ticket) |
| `/w/demo/p/DEMO/board` | Workspace member | [6. Plan work on the board and in sprints](#6-plan-work-on-the-board-and-in-sprints) |
| `/w/demo/p/DEMO/backlog` | Workspace member | [6. Plan work on the board and in sprints](#6-plan-work-on-the-board-and-in-sprints) |
| `/w/demo/p/DEMO/sprints` | Workspace member | [6. Plan work on the board and in sprints](#6-plan-work-on-the-board-and-in-sprints) |
| `/w/demo/p/DEMO/sprints/00000000-0000-4000-8000-000000000050` | Workspace member | [6. Plan work on the board and in sprints](#6-plan-work-on-the-board-and-in-sprints) |
| `/w/demo/p/DEMO/roadmap` | Workspace member | [6. Plan work on the board and in sprints](#6-plan-work-on-the-board-and-in-sprints) |
| `/w/demo/p/DEMO/releases` | Workspace member | [6. Plan work on the board and in sprints](#6-plan-work-on-the-board-and-in-sprints) |
| `/w/demo/p/DEMO/docs` | Workspace member | [6. Plan work on the board and in sprints](#6-plan-work-on-the-board-and-in-sprints) |
| `/w/demo/p/DEMO/calendar` | Workspace member | [6. Plan work on the board and in sprints](#6-plan-work-on-the-board-and-in-sprints) |
| `/w/demo/p/DEMO/baselines` | Workspace member | [6. Plan work on the board and in sprints](#6-plan-work-on-the-board-and-in-sprints) |
| `/w/demo/day-plan` | Workspace member | [7. Organize your day and notifications](#7-organize-your-day-and-notifications) |
| `/w/demo/day-plan?view=team` | Workspace member | [7. Organize your day and notifications](#7-organize-your-day-and-notifications) |
| `/w/demo/notifications` | Workspace member | [7. Organize your day and notifications](#7-organize-your-day-and-notifications) |
| `/w/demo/day-plan?view=team` | Workspace member | [7. Organize your day and notifications](#7-organize-your-day-and-notifications) |
| `/w/demo/day-plan?view=reports` | Workspace member | [7. Organize your day and notifications](#7-organize-your-day-and-notifications) |
| `/w/demo/meetings` | Workspace member | [8. Run meetings and action items](#8-run-meetings-and-action-items) |
| `/w/demo/meetings/calendar` | Workspace member | [8. Run meetings and action items](#8-run-meetings-and-action-items) |
| `/w/demo/meetings/new` | Workspace member | [8. Run meetings and action items](#8-run-meetings-and-action-items) |
| `/w/demo/meetings/00000000-0000-4000-8000-000000000074` | Workspace member | [8. Run meetings and action items](#8-run-meetings-and-action-items) |
| `/w/demo/meetings/00000000-0000-4000-8000-000000000074/edit` | Workspace member | [8. Run meetings and action items](#8-run-meetings-and-action-items) |
| `/w/demo/wiki` | Workspace member | [9. Write and publish wiki pages](#9-write-and-publish-wiki-pages) |
| `/w/demo/wiki/pages` | Workspace member | [9. Write and publish wiki pages](#9-write-and-publish-wiki-pages) |
| `/w/demo/wiki/DOCS` | Workspace member | [9. Write and publish wiki pages](#9-write-and-publish-wiki-pages) |
| `/w/demo/wiki/DOCS/pages` | Workspace member | [9. Write and publish wiki pages](#9-write-and-publish-wiki-pages) |
| `/w/demo/wiki/DOCS/review` | Workspace member | [9. Write and publish wiki pages](#9-write-and-publish-wiki-pages) |
| `/w/demo/wiki/DOCS/labels` | Workspace member | [9. Write and publish wiki pages](#9-write-and-publish-wiki-pages) |
| `/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071` | Workspace member | [9. Write and publish wiki pages](#9-write-and-publish-wiki-pages) |
| `/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071/edit` | Workspace member | [9. Write and publish wiki pages](#9-write-and-publish-wiki-pages) |
| `/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071/history` | Workspace member | [9. Write and publish wiki pages](#9-write-and-publish-wiki-pages) |
| `/w/demo/wiki/DOCS/settings` | Workspace member | [9. Write and publish wiki pages](#9-write-and-publish-wiki-pages) |
| `/w/demo/wiki/DOCS/settings/templates/00000000-0000-4000-8000-000000000090/edit` | Workspace member | [9. Write and publish wiki pages](#9-write-and-publish-wiki-pages) |
| `/print/demo/DOCS/00000000-0000-4000-8000-000000000071` | Workspace member | [9. Write and publish wiki pages](#9-write-and-publish-wiki-pages) |
| `/account/profile` | Everyone (including signed-out visitors) | [10. Personal settings, feedback, and installation](#10-personal-settings-feedback-and-installation) |
| `/account/security` | Everyone (including signed-out visitors) | [10. Personal settings, feedback, and installation](#10-personal-settings-feedback-and-installation) |
| `/account/notifications` | Everyone (including signed-out visitors) | [10. Personal settings, feedback, and installation](#10-personal-settings-feedback-and-installation) |
| `/account/workspaces` | Everyone (including signed-out visitors) | [10. Personal settings, feedback, and installation](#10-personal-settings-feedback-and-installation) |
| `/feedback` | Everyone (including signed-out visitors) | [10. Personal settings, feedback, and installation](#10-personal-settings-feedback-and-installation) |
| `/feedback/00000000-0000-4000-8000-0000000000f0` | Everyone (including signed-out visitors) | [10. Personal settings, feedback, and installation](#10-personal-settings-feedback-and-installation) |
| `/w/demo/settings` | Workspace owner | [11. Workspace settings (owners)](#11-workspace-settings-owners) |
| `/w/demo/settings/members` | Workspace owner | [11. Workspace settings (owners)](#11-workspace-settings-owners) |
| `/w/demo/settings/invites` | Workspace owner | [11. Workspace settings (owners)](#11-workspace-settings-owners) |
| `/w/demo/settings/statuses` | Workspace owner | [11. Workspace settings (owners)](#11-workspace-settings-owners) |
| `/w/demo/settings/types` | Workspace owner | [11. Workspace settings (owners)](#11-workspace-settings-owners) |
| `/w/demo/settings/tokens` | Workspace owner | [12. Integrations, storage, and AI (owners)](#12-integrations-storage-and-ai-owners) |
| `/w/demo/settings/webhooks` | Workspace owner | [12. Integrations, storage, and AI (owners)](#12-integrations-storage-and-ai-owners) |
| `/w/demo/settings/automations` | Workspace owner | [12. Integrations, storage, and AI (owners)](#12-integrations-storage-and-ai-owners) |
| `/w/demo/settings/git` | Workspace owner | [12. Integrations, storage, and AI (owners)](#12-integrations-storage-and-ai-owners) |
| `/w/demo/settings/workflows` | Workspace owner | [12. Integrations, storage, and AI (owners)](#12-integrations-storage-and-ai-owners) |
| `/w/demo/settings/storage` | Workspace owner | [12. Integrations, storage, and AI (owners)](#12-integrations-storage-and-ai-owners) |
| `/w/demo/settings/ai` | Workspace owner | [12. Integrations, storage, and AI (owners)](#12-integrations-storage-and-ai-owners) |
| `/w/demo/p/DEMO/settings` | Project lead | [13. Project settings (leads)](#13-project-settings-leads) |
| `/w/demo/p/DEMO/settings?tab=members` | Project lead | [13. Project settings (leads)](#13-project-settings-leads) |
| `/w/demo/p/DEMO/settings?tab=workflow` | Project lead | [13. Project settings (leads)](#13-project-settings-leads) |
| `/w/demo/p/DEMO/settings?tab=fields` | Project lead | [13. Project settings (leads)](#13-project-settings-leads) |
| `/w/demo/p/DEMO/settings?tab=labels` | Project lead | [13. Project settings (leads)](#13-project-settings-leads) |
| `/w/demo/p/DEMO/settings?tab=releases` | Project lead | [13. Project settings (leads)](#13-project-settings-leads) |
| `/w/demo/p/DEMO/settings?tab=templates` | Project lead | [13. Project settings (leads)](#13-project-settings-leads) |
| `/w/demo/p/DEMO/settings?tab=docs` | Project lead | [13. Project settings (leads)](#13-project-settings-leads) |
| `/w/demo/p/DEMO/settings?tab=danger` | Project lead | [13. Project settings (leads)](#13-project-settings-leads) |
| `/admin` | System admin | [14. System admin overview and health](#14-system-admin-overview-and-health) |
| `/admin/health` | System admin | [14. System admin overview and health](#14-system-admin-overview-and-health) |
| `/admin/users` | System admin | [15. Users and workspaces (system admin)](#15-users-and-workspaces-system-admin) |
| `/admin/workspaces` | System admin | [15. Users and workspaces (system admin)](#15-users-and-workspaces-system-admin) |
| `/admin/audit` | System admin | [16. Audit, activity, and announcements (system admin)](#16-audit-activity-and-announcements-system-admin) |
| `/admin/activity` | System admin | [16. Audit, activity, and announcements (system admin)](#16-audit-activity-and-announcements-system-admin) |
| `/admin/announcements` | System admin | [16. Audit, activity, and announcements (system admin)](#16-audit-activity-and-announcements-system-admin) |
| `/admin/settings/images` | System admin | [17. Instance settings (system admin)](#17-instance-settings-system-admin) |
| `/admin/settings/video` | System admin | [17. Instance settings (system admin)](#17-instance-settings-system-admin) |
| `/admin/settings/virus-scan` | System admin | [17. Instance settings (system admin)](#17-instance-settings-system-admin) |
| `/admin/settings/reactions` | System admin | [17. Instance settings (system admin)](#17-instance-settings-system-admin) |
| `/w/demo/chat` | Workspace member | [18. Workspace AI chat](#18-workspace-ai-chat) |
| `/notes` | Workspace member | [19. Private notes](#19-private-notes) |

<!-- TUTORIAL:END -->

## Roles and permissions

Agile has two workspace roles and a separate system-admin role.

| Role | What it means |
| --- | --- |
| Workspace member | Creates and edits tickets, joins wiki spaces, runs sprints, and uses personal planning tools. |
| Workspace owner | Everything a member can do, plus workspace settings, members and invites, integrations, storage and AI configuration, and creating wiki spaces. |
| Project lead | A member with extra rights on one restricted project: its settings, members, releases and components. |
| Project viewer / member | Listed on a restricted project with read-only or member access. People not listed cannot see a restricted project. |
| System admin | Manages the installation from `/admin` (users, workspaces, health, audit, announcements). Admins hold no workspace memberships. |

## Getting access and signing in

- **Invitation only:** there is no public sign-up. A workspace owner invites you by email.
- **New account:** open `/invite/<token>` from the invitation email and choose a display name.
- **Existing account:** sign in first, then accept the invite from Account → Workspaces (`/account/workspaces`). The same page lets you switch workspaces.
- **Sign in:** enter your email at `/login`, then the six-digit code from your inbox. Codes are single-use and expire quickly. A magic link is an alternative.
- **Two-factor authentication:** if enabled, enter an authenticator or recovery code at `/login/2fa`. You can set up 2FA and manage recovery codes in Account → Security.

## Finding your way around

- `/w` lists the workspaces you belong to; `/w/<ws>` opens a workspace overview and `/w/<ws>/projects` its projects.
- The left sidenav lists Home, Projects, Wiki, Reports, Day plan, AI chat (when enabled), Meetings, Notes and Settings as icon-and-label rows, followed by your starred (favourite) projects and the project you are in under **Projects** with their full names. Inside a project only its own row is highlighted. It starts folded to icons, with names in tooltips; the button at the top left opens it and your choice is remembered. It also folds while an AI chat panel is docked. The avatar at the foot links to your profile; the account area's sidebar then groups Account, Switch workspace (your workspaces with the current one ticked, then **All workspaces**) and Help (**Feedback**, **Documentation**), with **Log out** at the bottom. The context sidebar shows the section's pages.
- Inside a project, the card at the top of the sidebar shows the project's full name and icon (no white card background), plus which day of the active sprint it is (one dot per day, up to 14).
- The top bar holds the workspace name (links to its home), the breadcrumb, the search button, `+ Create` and notifications.
- `⌘K` opens the command palette for tickets, pages and actions. Press `C` to create work, `/` to focus search, `M` to write a comment, and `?` for shortcut help.

## Working with tickets

- **Create:** press `C` in a project, or use **Create → Ticket** in the top bar. Enter a summary, type and fields, then save.
- **Find:** the ticket list’s search box matches plain text. **Filters** covers status, assignee (including **Unassigned**), priority and label, and you can save frequent views. Search (`/w/<ws>/search`) accepts keys such as `DEMO-1`, keywords and filters, and respects permissions.
- **Edit:** open the full ticket page (`/w/<ws>/tickets/<KEY-N>`) or the side panel to change status, assignee, priority, due date, estimate, labels and custom fields inline. Only the statuses your ticket’s workflow lets you move to are offered (some moves are reserved for the assignee, reporter, project lead or owner), and a dialog asks for any values the move requires. A move can also wait for all subtasks to be done, or assign someone and add a comment afterwards.
- **Side panel:** on screens 768px and wider it sits beside the board or list, which stays usable: pick another ticket to switch to it. The navigation shrinks to icons until you close the panel (Close button or `Esc` while in the panel). On narrower screens it covers the page.
- **Describe and discuss:** write rich-text descriptions and comments, type `@` to mention a teammate, and use `#` to reference a ticket. Comments support one level of replies, reactions, closing and reopening threads, and one pinned summary thread per ticket.
- **Attach and link:** upload files to a ticket or comment; link related tickets (blocks, relates, duplicates), watchers, subtasks and Git pull requests or branches. Every change appears in the Activity tab.
- **Archive:** use the `⋯` menu. A ticket with live subtasks cannot be archived; other children are detached and restoring the parent does not reattach them.

## Boards, backlog and sprints

- **Board:** drag cards between status columns, or change grouping and quick filters. Each column is at most as tall as the window and scrolls on its own; hold a dragged card near its top or bottom edge to scroll it. Columns a card may not move to are dimmed while you drag it. If a submitted move lacks required values, a dialog asks for them.
- **Backlog:** order upcoming work and move tickets into the active sprint.
- **Sprints:** create, start and complete sprints. Completion preserves history and rolls unfinished work over to the chosen target. Sprint detail pages show burndown and scope changes.
- **Other planning views:** Epics hierarchy, Roadmap timeline, Releases, Components, Project calendar, Triage queue and Baselines for comparing snapshots.

## Workspace configuration (owners)

- **Members and invites:** add or remove members, resend setup emails and manage pending invites.
- **Statuses and types:** define workspace statuses and ticket types. To add a status, open **Settings → Statuses** (`/w/<ws>/settings/statuses`), enter a name, choose a category (To do, In progress or Done) and a color, and add it. Use the up and down arrows to set the board column order. Statuses apply to every project in the workspace.
- **API tokens:** mint workspace-scoped bearer tokens with read or write scopes; the secret is shown once.
- **Webhooks and automations:** configure signed outbound webhooks, chat notifications, inbound Git integrations and trigger/condition/action rules. Project leads can also manage automation rules for the projects they lead; workspace-wide rules stay with owners. A rule must name existing, active statuses; rules that no longer do are marked in the list. A review recipe picks your “In review” status, or leaves the status blank for you to choose.
- **Storage and AI:** review attachment usage and configure one OpenAI-compatible AI provider with an encrypted API key.

## Project configuration (leads)

Project settings cover the project name and key, icon, restricted-access switch and member roles, custom fields, labels, components, releases and templates.

## Reports and meetings

- **Reports** show status timelines, cycle and lead time, throughput, workload, aging and sprint commitment. Sprint reports add burndown and scope.
  - **Workspace reports** (`/w/<ws>/reports`, from the left rail) cover every project you can view, and **Filters** can narrow them to one.
  - **Project reports** (`/w/<ws>/p/<KEY>/reports`, from the project sidebar or overview) cover that project only. Pick a report from the tabs; **Filters** covers type, assignee and dates. **Workspace reports** opens the same report across all projects.
- **Meetings** (`/w/<ws>/meetings`) support agendas, attendees, outcomes, action items, attachments and a Month/Week calendar view.

## Wiki

- **Project docs:** a space linked to a project (**Project settings**, project lead or workspace owner) is that project’s Docs. Its pages show the project sidebar to people who can view the project, with **All spaces** leading back to the wiki. A space belongs to one project at a time: unlink it before linking it elsewhere. The account menu’s **Documentation** item is the app’s own help guides, not your wiki.
- **Spaces and pages:** spaces have their own access levels; pages form a hierarchy shown in the sidebar tree. Page-level permissions add finer control.
- **Edit and publish:** editing autosaves a private draft. Publishing merges non-overlapping changes with the current version and shows conflict panels when the same block changed on both sides. Every publish creates a version you can inspect or restore.
- **Collaboration:** inline comments, reactions, labels, backlinks, ticket references and page templates. Closed and pinned comment threads work as on tickets.
- **Verification:** page owners, review due dates and stale-content views help keep pages current.

## AI help (optional)

When a workspace owner connects an OpenAI-compatible provider, members can use AI drafting for ticket descriptions. Drafts are always previewed and inserted manually; nothing is saved automatically.

For conversation, open **AI chat** in the left rail (`/w/<ws>/chat`) or the slide-over panel from a project page. Choose a project or **No project** in the picker; changing the choice starts a new chat. Your history lists chats across the workspace, labelled by project, ticket or page, and folders are shared across the workspace.

- **On a ticket** (full page or side panel), **Ask AI** continues the last chat about that ticket and reads the ticket, comments, parent, children, linked tickets and mentioning wiki pages that you may access. A context chip lists what is read and lets you remove items.
- **On a published wiki page**, **Ask AI** reads the page, open comments, child pages, linked pages and mentioned tickets.
- **App help:** ask how to do something, such as “How do I add a status?”, or why something was refused. The answer comes from this guide and the app’s rules, says which role you need and links to the guide section.
- **References:** type `@` to attach up to five readable tickets or published wiki pages.
- **Files:** text uploads are always allowed; PDFs and images are sent only when a workspace owner enables each switch.

Chats are private to their author and are deleted 90 days after the last message; up to 10 pinned chats are kept regardless of age.

## Personal planning

- **Day plan** (`/w/<ws>/day-plan`): daily plan with timers, notes, optional planned times, plain-text items (such as "support rotation"), team-visible blockers with a short reason, an add box that switches between searching your work and writing text, carryover from the last planned day (blockers carry with it), hidden items and your own range history. Times show in half hours; there are no hour totals or CSV export.
- **Team tab** (`/w/<ws>/day-plan?view=team`): shared day view opening on a per-person list (you first) of Now, Next, Done and, on past days, Not finished, including invited meetings. A toggle switches to the 24-hour timeline. The selected day is shared with My day. Planned times appear in your timezone; items without one stay on the day their owner picked. Hidden items and notes stay private, and looking at this tab does not require the first-use notice.
- **Timeline** (on the Team tab): a line marks the current time on today. Stretch the hours by pinching (touch screen or trackpad), dragging the hour header with a mouse, Ctrl/⌘ + scroll, or the −, + and Fit buttons. The zoom level is remembered in this browser.
- **Timezone:** dates and times follow the timezone in your profile. Search the picker by city, region or offset (`tokyo`, `asia`, `+09`). If your computer is on a different timezone, a bar offers **Use …** to save the computer's zone, or **Dismiss** to hide it in this browser until either zone changes. A new account is on `UTC`.
- **Notifications:** in-app inbox with read, snooze and archive, optional email notifications and a daily digest, per-type preferences, due-date alerts and a personal `.ics` feed.

## Private notes

`/notes` (the **Notes** item at the bottom of the rail) is your own notebook, shared with nobody and kept outside workspaces. The left column lists your notes in your own drag order, showing the title, the first few lines and the last updated date; drag the grip on a row to reorder. The right pane lets you edit the title and body with the wiki formatting tools — headings, lists, tables, quotes, code blocks, links and panels. Uploads, diagrams, embeds, mentions and ticket chips are not available, and local file drops are ignored.

A note opens in a read view; **Edit** switches to the editor, and new notes or notes with an unsaved draft open there directly. **Save** (or `⌘/Ctrl+Enter`) returns to reading, `⌘/Ctrl+S` saves and keeps you editing, and **Discard changes** drops the draft.

Changes are saved only when you press **Save** (or `⌘/Ctrl+S`, `⌘/Ctrl+Enter`). Until then the draft stays in this browser, is restored after a refresh, and the note carries a dot in the list. If the note was saved elsewhere in the meantime, you choose between **Keep my draft** (then Save to replace the other version) and **Use saved version**. The search box finds notes by title or text; drag order cannot be changed while searching. Delete asks for confirmation and cannot be undone.

## Feedback, language and installation

- `/feedback` is an instance-wide board for bug reports and feature requests about the app itself, open to signed-in users.
- **Language:** choose English or 日本語 from the language switcher or Account → Profile. User-authored content is never translated automatically.
- **Theme:** choose Light, Dark or System in Account → Profile.
- **Install the app:** use your browser's install option to add Agile to your desktop or phone. Workspace data is online-only; only a static offline page is cached.

## Screenshots

For people who run Agile from the source code. The screenshot command captures every page, including each Project settings tab and each Home, Reports and Day plan view.

1. Start the development services (`bash scripts/stack.sh dev up`) and apply migrations (`pnpm migrate`). Use a development database only: the command adds sample data to it.
2. Install the browser once: `pnpm exec playwright install chromium`.
3. Stop any running `pnpm dev`, then run `pnpm screenshots`. It starts its own server on port 3100.

Images are written to `screenshots/desktop/` (1280×900, full page), replacing the previous run. Files are numbered and named after the page and its tab or view, for example `…-w-demo-p-DEMO-settings-members.png`. `report.json` in the same folder lists each route, file and HTTP status, plus any failures; the command exits with an error if a page fails.

| Option | Effect |
| --- | --- |
| `SCREENSHOT_ONLY=settings,reports pnpm screenshots` | Capture only routes containing one of these words (`ROOT` means `/`) |
| `SCREENSHOT_BASE_URL=http://localhost:4000 pnpm screenshots` | Use a server that is already running |
| `SCREENSHOT_PORT=3200 pnpm screenshots` | Change the temporary server's port |

To refresh the images in this guide, run a full capture, then `node scripts/update-user-guide-tutorial.mjs --from-screenshots`.

## Common questions

- **I didn't get a sign-in code.** Check spam, then request a new code; codes expire quickly and are limited per address.
- **A save says the item changed.** Someone else edited it first. Reload to see their changes, then reapply yours or publish your draft as a new version on wiki pages.
- **An upload failed.** Check the file size and type; uploads are virus-scanned and may be refused if the scanner is unavailable.
- **I can't find the install option.** Install is offered by the browser (often a menu item) and requires a supported browser and HTTPS.
- **The installed app says I'm offline.** Workspace pages need a connection; reconnect and try again.
- **A page, project or space is missing.** It may be archived, restricted, or deleted. Ask a workspace owner or system admin.

## Connecting a Git repository

Workspace owners open **Settings → Git** and choose **Connect repository**. The steps are: pick or add a connection; choose a repository from the list (or type its name) and its project; choose the ticket status for "PR opened" and "PR merged"; then **Send test**. The status choices become ordinary automation rules for the project, so they also apply to its other repositories, and you can edit them under **Automations**.

Each repository shows its last event and a hint when something is wrong. GitHub needs the App's **Webhooks: read and write** permission; GitLab needs an `api`-scope token with the Maintainer role. `APP_URL` must be reachable from the Git host. Removing a repository or connection also removes the webhook Agile created; if the Git host refuses, delete it there. Hand-made inbound endpoints are under **Advanced** on the same page.
