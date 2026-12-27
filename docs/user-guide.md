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
## Illustrated quick-start tutorial (by role)

Step through every area of Agile, from your first sign-in to system administration, with screenshots from the real sample workspace. A complete page map follows the chapters.

  - [0. Choose your path](#tutorial-welcome)
  - [1. Sign in with an email code](#tutorial-sign-in)
  - [2. Accept an invitation (newcomers)](#tutorial-invite)
  - [3. Find your way around the workspace](#tutorial-workspace)
  - [4. Create and find tickets](#tutorial-tickets)
  - [5. Collaborate on a ticket](#tutorial-ticket-detail)
  - [6. Plan work on the board and in sprints](#tutorial-board-sprints)
  - [7. Organize your day, to-dos, and notifications](#tutorial-day-plan)
  - [8. Run meetings and action items](#tutorial-meetings)
  - [9. Write and publish wiki pages](#tutorial-wiki)
  - [10. Personal settings, feedback, and installation](#tutorial-account)
  - [11. Workspace settings (owners)](#tutorial-owner-settings)
  - [12. Integrations, storage, and AI (owners)](#tutorial-owner-integrations)
  - [13. Project settings (leads)](#tutorial-project-lead)
  - [14. System admin overview and health](#tutorial-admin-overview)
  - [15. Users and workspaces (system admin)](#tutorial-admin-users)
  - [16. Audit, activity, and announcements (system admin)](#tutorial-admin-audit)
  - [17. Instance settings (system admin)](#tutorial-admin-settings)
  - [18. Project AI chat](#tutorial-project-chat)

### 0. Choose your path

**For:** Everyone (including signed-out visitors)

1. **Signed-out visitor:** the landing page (/), docs (/docs, /docs/docker), component showcase (/showcase), and the sign-in pages are public; everything inside a workspace needs an invite and sign-in.
2. **Workspace member:** create and edit tickets, join wiki spaces, run sprints, manage your Day plan, to-dos, notifications, and personal settings.
3. **Project lead:** a member with extra rights on one project — its settings, statuses, members, releases, and components.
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
2. Open a project (/w/demo/p/DEMO) for its overview, board, backlog, tickets, triage, epics, sprints, roadmap, releases, project docs, calendar, and baselines.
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

### 7. Organize your day, to-dos, and notifications

**For:** Workspace member

1. **Day plan** (/w/demo/day-plan): add personal items, reorder, start a timer, and mark work done; switch to **Team view** (/w/demo/team-now) to see teammates' focus.
2. **To-dos** (/w/demo/todos): keep private checkout lists, checklist items, and quick notes that only you can see.
3. **Notifications** (/w/demo/notifications): mark read, snooze, or archive mentions, assignments, and due reminders.

![Personal Day plan with planned work items and notes](screenshots/08-day-plan.png)

*Your Day plan collects assigned work so you can decide what to tackle first.*

### 8. Run meetings and action items

**For:** Workspace member

1. **Meetings** (/w/demo/meetings) lists upcoming and past meetings; the calendar view is at /w/demo/meetings/calendar.
2. Create a meeting (/w/demo/meetings/new) with a date, kind, agenda page, and attendees.
3. Open a meeting (/w/demo/meetings/<id>) to edit outcomes or convert action items into tickets, and use /w/demo/meetings/<id>/edit to change details.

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
3. **Notifications** (/account/notifications): choose email preferences and copy your personal calendar feed URL.
4. **Workspaces** (/account/workspaces): see and switch between workspaces; **Feedback** (/feedback) collects installation-wide ideas and bug reports. Use the install prompt to add Agile to your device's home screen.

![Account settings with profile, language, theme, and security options](screenshots/11-account.png)

*Your account settings hold your name, avatar, language, theme, 2FA, and calendar feed.*

### 11. Workspace settings (owners)

**For:** Workspace owner

1. **Settings → Members** (/w/demo/settings/members) and **Invites** (/w/demo/settings/invites): invite people, change roles, or remove members (removal revokes their grants and tokens).
2. **Statuses** (/w/demo/settings/statuses) and **Types** (/w/demo/settings/types): define the workflow categories and ticket hierarchy rules.
3. **Settings** (/w/demo/settings): workspace name, icon, and general options.

![Workspace members page with roles and invite controls](screenshots/12-workspace-members.png)

*Owners manage membership, invites, statuses, types, integrations, storage, and AI.*

### 12. Integrations, storage, and AI (owners)

**For:** Workspace owner

1. **API tokens** (/w/demo/settings/tokens): mint a read/write scoped token (shown once, expires after 90 days) and revoke it immediately when no longer needed.
2. **Webhooks** (/w/demo/settings/webhooks): subscribe to events, rotate the signing secret, ping, and inspect deliveries.
   - **Inbound endpoints** (same page) connect a git host. Open **Setup and recent deliveries** on an endpoint to see which events to enable and what happened to the last 20 deliveries. A delivery with a wrong secret is not listed; check your git host's own log for it.
   - Linked branches, commits and pull requests show in a ticket's **Development** panel. CI results are read from GitHub and GitLab. If something is linked to the wrong ticket, anyone who can edit the ticket can remove the link; later events will not add it back.
3. **Automations** (/w/demo/settings/automations): configure triggers, conditions, actions, and actor; review run history.
4. **Storage** (/w/demo/settings/storage) sets attachment quotas; **AI** (/w/demo/settings/ai) connects an optional AI server for drafting, summaries, and project chat.

![API token management page showing prefixes and scopes](screenshots/13-api-tokens.png)

*API tokens expire after 90 days; webhook secrets and automation actors are tied to their creator.*

### 13. Project settings (leads)

**For:** Project lead

1. Open **Project settings** (/w/demo/p/DEMO/settings) to edit the name, key, lead, triage assignees, and archive state.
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

### 18. Project AI chat

**For:** Workspace member

1. **Ask AI** (the cat icon) in the top bar of any project page opens the chat in a right sidebar (a slide-over panel on screens under 768px); while it is open the left navigation shows icons only, with names on hover. The **⋯** menu at the top of the chat holds New chat, History, Copy chat, Download as Markdown and Open full page. **Open full page** opens the chat over the current page, keeping the left-hand rail and top bar; from 768px the history stays listed on the left. Closing it returns to the page. **AI chat** in the rail opens the same view at /w/demo/chat. Pick a project there, or **No project** for general questions that read no workspace data; picking a different one starts a new chat. Its history lists all your chats, each labelled with its project, ticket or page, and opening one switches to it. Folders are the same everywhere.

**Ask about a ticket.** A ticket page and the ticket side panel have their own **Ask AI** button. It continues your last chat about that ticket, or starts one. The AI then reads the ticket, its comments, its parent, child and linked tickets, and wiki pages that mention it or are linked from its description, leaving out anything you cannot open. The chip above the message box (for example "DEMO-12 + 4 tickets, 2 pages") lists what it reads and says if something was cut to fit; **×** removes it. A chat you have open stays as it is when the ticket changes, and **New chat about this ticket** starts one for the ticket on screen. If the ticket is deleted or moved to another project, its chats are hidden. Attachments on linked items are not read, and the AI does not change anything.
   **Ask about a wiki page.** A published wiki page has its own **Ask AI** button, which works like the one on a ticket. The AI reads the page, its open comment threads, its child pages, the pages it links to and the tickets it mentions, leaving out anything you cannot open. If the space belongs to a project where you may use AI, the chat is saved with that project. Otherwise it has no project: it is listed only beside other chats without a project, and `@` offers wiki pages but not tickets. If the page is archived, deleted or closed to you, its chats are hidden.
   To ask about a specific ticket or wiki page, type `@` in the message box (or press **Add reference**) and pick it. It stays attached to the chat until you remove it; removal is saved at once. With something attached to an empty chat, the suggested questions are about the attachment.
2. Ask about blocked work, assignee load, or a specific ticket key (for example DEMO-1); replies stream and can be stopped. Each message shows who wrote it and when, with small buttons below it to copy, edit or regenerate. **Regenerate** on the last answer asks the same question again and replaces the answer. The pencil on your latest question lets you reword it: the new question and its answer replace the old pair, and the chat keeps its title. Answers can include tables, italics and web links (hover a link to see its address). An empty chat greets you with a line that follows your local time of day, the day of the week, or what you have attached.
3. Answers use only project tickets, the active sprint, mentioned ticket details and comments, and accessible recent wiki pages; partial context is flagged in the panel.
   To ask about a file, press the paperclip, or paste or drag it into the message box. Text files (`.txt`, `.md`, `.csv`, `.json`, `.log`) up to 1 MB are always accepted: 3 files per question and 10 per chat. If a workspace owner has turned on **Allow PDF uploads** under Settings → AI, you can also attach PDFs up to 10 MB and 50 pages. A PDF needs selectable text, so scanned or password-protected ones cannot be read. If a workspace owner has turned on **Allow image uploads** there, you can also attach PNG, JPG and WebP images up to 5 MB; they are resized, their metadata is removed, and only the latest 3 are sent with a question. File text and images are sent to the workspace's AI server, and long files are only partly read. Under an answer, **Files from referenced items** downloads the attachments of the tickets and pages it used (the AI does not read those). Code blocks and tables in answers have a download button.
4. **New chat** starts a fresh conversation. **History** lists your past chats in this project, newest first: select one to reopen and continue it, or delete it. The trash button under the message box deletes the chat you are reading.
5. Chats are saved on the server, so they follow you to other devices; opening the panel shows your most recent one. While you stay in the workspace, each project keeps the chat you had open, with its unsent text, even if you visit other pages in between. Only you can see them in the app. Each project keeps your 50 latest (chats without a project have their own 50), and a chat is deleted 90 days after its last message.

![Project AI chat page with suggested prompts and a message composer](screenshots/19-project-chat.png)

*When the workspace enables an AI server, members can ask about a project, or ask general questions, from the top bar's Ask AI panel or the full-page chat.*

### Complete page map (who can open each page)

| Page | Primary role | Explained in |
| --- | --- | --- |
| `/` | Everyone (including signed-out visitors) | [0. Choose your path](#tutorial-welcome) |
| `/docs` | Everyone (including signed-out visitors) | [0. Choose your path](#tutorial-welcome) |
| `/docs/docker` | Everyone (including signed-out visitors) | [0. Choose your path](#tutorial-welcome) |
| `/showcase` | Everyone (including signed-out visitors) | [0. Choose your path](#tutorial-welcome) |
| `/no-access` | Everyone (including signed-out visitors) | [0. Choose your path](#tutorial-welcome) |
| `/maintenance` | Everyone (including signed-out visitors) | [0. Choose your path](#tutorial-welcome) |
| `/500` | Everyone (including signed-out visitors) | [0. Choose your path](#tutorial-welcome) |
| `/login` | Everyone (including signed-out visitors) | [1. Sign in with an email code](#tutorial-sign-in) |
| `/login/code?email=owner%40example.test` | Everyone (including signed-out visitors) | [1. Sign in with an email code](#tutorial-sign-in) |
| `/login/2fa` | Everyone (including signed-out visitors) | [1. Sign in with an email code](#tutorial-sign-in) |
| `/auth/magic/magic-demo-token` | Everyone (including signed-out visitors) | [1. Sign in with an email code](#tutorial-sign-in) |
| `/auth/magic/expired` | Everyone (including signed-out visitors) | [1. Sign in with an email code](#tutorial-sign-in) |
| `/invite/screenshot-invite-token` | Workspace owner | [2. Accept an invitation (newcomers)](#tutorial-invite) |
| `/account/workspaces` | Workspace owner | [2. Accept an invitation (newcomers)](#tutorial-invite) |
| `/w` | Workspace member | [3. Find your way around the workspace](#tutorial-workspace) |
| `/w/demo` | Workspace member | [3. Find your way around the workspace](#tutorial-workspace) |
| `/w/demo/projects` | Workspace member | [3. Find your way around the workspace](#tutorial-workspace) |
| `/w/demo/p/DEMO` | Workspace member | [3. Find your way around the workspace](#tutorial-workspace) |
| `/w/demo/dashboard` | Workspace member | [3. Find your way around the workspace](#tutorial-workspace) |
| `/w/demo/reports` | Workspace member | [3. Find your way around the workspace](#tutorial-workspace) |
| `/w/demo/people/00000000-0000-4000-8000-000000000002` | Workspace member | [3. Find your way around the workspace](#tutorial-workspace) |
| `/w/demo/p/DEMO/tickets` | Workspace member | [4. Create and find tickets](#tutorial-tickets) |
| `/w/demo/p/DEMO/triage` | Workspace member | [4. Create and find tickets](#tutorial-tickets) |
| `/w/demo/p/DEMO/epics` | Workspace member | [4. Create and find tickets](#tutorial-tickets) |
| `/w/demo/search?q=DEMO-1` | Workspace member | [4. Create and find tickets](#tutorial-tickets) |
| `/w/demo/tickets/DEMO-1` | Workspace member | [5. Collaborate on a ticket](#tutorial-ticket-detail) |
| `/w/demo/p/DEMO/board` | Workspace member | [6. Plan work on the board and in sprints](#tutorial-board-sprints) |
| `/w/demo/p/DEMO/backlog` | Workspace member | [6. Plan work on the board and in sprints](#tutorial-board-sprints) |
| `/w/demo/p/DEMO/sprints` | Workspace member | [6. Plan work on the board and in sprints](#tutorial-board-sprints) |
| `/w/demo/p/DEMO/sprints/00000000-0000-4000-8000-000000000050` | Workspace member | [6. Plan work on the board and in sprints](#tutorial-board-sprints) |
| `/w/demo/p/DEMO/roadmap` | Workspace member | [6. Plan work on the board and in sprints](#tutorial-board-sprints) |
| `/w/demo/p/DEMO/releases` | Workspace member | [6. Plan work on the board and in sprints](#tutorial-board-sprints) |
| `/w/demo/p/DEMO/docs` | Workspace member | [6. Plan work on the board and in sprints](#tutorial-board-sprints) |
| `/w/demo/p/DEMO/calendar` | Workspace member | [6. Plan work on the board and in sprints](#tutorial-board-sprints) |
| `/w/demo/p/DEMO/baselines` | Workspace member | [6. Plan work on the board and in sprints](#tutorial-board-sprints) |
| `/w/demo/day-plan` | Workspace member | [7. Organize your day, to-dos, and notifications](#tutorial-day-plan) |
| `/w/demo/team-now` | Workspace member | [7. Organize your day, to-dos, and notifications](#tutorial-day-plan) |
| `/w/demo/todos` | Workspace member | [7. Organize your day, to-dos, and notifications](#tutorial-day-plan) |
| `/w/demo/notifications` | Workspace member | [7. Organize your day, to-dos, and notifications](#tutorial-day-plan) |
| `/w/demo/meetings` | Workspace member | [8. Run meetings and action items](#tutorial-meetings) |
| `/w/demo/meetings/calendar` | Workspace member | [8. Run meetings and action items](#tutorial-meetings) |
| `/w/demo/meetings/new` | Workspace member | [8. Run meetings and action items](#tutorial-meetings) |
| `/w/demo/meetings/00000000-0000-4000-8000-000000000074` | Workspace member | [8. Run meetings and action items](#tutorial-meetings) |
| `/w/demo/meetings/00000000-0000-4000-8000-000000000074/edit` | Workspace member | [8. Run meetings and action items](#tutorial-meetings) |
| `/w/demo/wiki` | Workspace member | [9. Write and publish wiki pages](#tutorial-wiki) |
| `/w/demo/wiki/pages` | Workspace member | [9. Write and publish wiki pages](#tutorial-wiki) |
| `/w/demo/wiki/DOCS` | Workspace member | [9. Write and publish wiki pages](#tutorial-wiki) |
| `/w/demo/wiki/DOCS/pages` | Workspace member | [9. Write and publish wiki pages](#tutorial-wiki) |
| `/w/demo/wiki/DOCS/review` | Workspace member | [9. Write and publish wiki pages](#tutorial-wiki) |
| `/w/demo/wiki/DOCS/labels` | Workspace member | [9. Write and publish wiki pages](#tutorial-wiki) |
| `/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071` | Workspace member | [9. Write and publish wiki pages](#tutorial-wiki) |
| `/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071/edit` | Workspace member | [9. Write and publish wiki pages](#tutorial-wiki) |
| `/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071/history` | Workspace member | [9. Write and publish wiki pages](#tutorial-wiki) |
| `/w/demo/wiki/DOCS/settings` | Workspace member | [9. Write and publish wiki pages](#tutorial-wiki) |
| `/w/demo/wiki/DOCS/settings/templates/00000000-0000-4000-8000-000000000090/edit` | Workspace member | [9. Write and publish wiki pages](#tutorial-wiki) |
| `/account/profile` | Everyone (including signed-out visitors) | [10. Personal settings, feedback, and installation](#tutorial-account) |
| `/account/security` | Everyone (including signed-out visitors) | [10. Personal settings, feedback, and installation](#tutorial-account) |
| `/account/notifications` | Everyone (including signed-out visitors) | [10. Personal settings, feedback, and installation](#tutorial-account) |
| `/account/workspaces` | Everyone (including signed-out visitors) | [10. Personal settings, feedback, and installation](#tutorial-account) |
| `/feedback` | Everyone (including signed-out visitors) | [10. Personal settings, feedback, and installation](#tutorial-account) |
| `/w/demo/settings` | Workspace owner | [11. Workspace settings (owners)](#tutorial-owner-settings) |
| `/w/demo/settings/members` | Workspace owner | [11. Workspace settings (owners)](#tutorial-owner-settings) |
| `/w/demo/settings/invites` | Workspace owner | [11. Workspace settings (owners)](#tutorial-owner-settings) |
| `/w/demo/settings/statuses` | Workspace owner | [11. Workspace settings (owners)](#tutorial-owner-settings) |
| `/w/demo/settings/types` | Workspace owner | [11. Workspace settings (owners)](#tutorial-owner-settings) |
| `/w/demo/settings/tokens` | Workspace owner | [12. Integrations, storage, and AI (owners)](#tutorial-owner-integrations) |
| `/w/demo/settings/webhooks` | Workspace owner | [12. Integrations, storage, and AI (owners)](#tutorial-owner-integrations) |
| `/w/demo/settings/automations` | Workspace owner | [12. Integrations, storage, and AI (owners)](#tutorial-owner-integrations) |
| `/w/demo/settings/storage` | Workspace owner | [12. Integrations, storage, and AI (owners)](#tutorial-owner-integrations) |
| `/w/demo/settings/ai` | Workspace owner | [12. Integrations, storage, and AI (owners)](#tutorial-owner-integrations) |
| `/w/demo/p/DEMO/settings` | Project lead | [13. Project settings (leads)](#tutorial-project-lead) |
| `/admin` | System admin | [14. System admin overview and health](#tutorial-admin-overview) |
| `/admin/health` | System admin | [14. System admin overview and health](#tutorial-admin-overview) |
| `/admin/users` | System admin | [15. Users and workspaces (system admin)](#tutorial-admin-users) |
| `/admin/workspaces` | System admin | [15. Users and workspaces (system admin)](#tutorial-admin-users) |
| `/admin/audit` | System admin | [16. Audit, activity, and announcements (system admin)](#tutorial-admin-audit) |
| `/admin/activity` | System admin | [16. Audit, activity, and announcements (system admin)](#tutorial-admin-audit) |
| `/admin/announcements` | System admin | [16. Audit, activity, and announcements (system admin)](#tutorial-admin-audit) |
| `/admin/settings/images` | System admin | [17. Instance settings (system admin)](#tutorial-admin-settings) |
| `/admin/settings/video` | System admin | [17. Instance settings (system admin)](#tutorial-admin-settings) |
| `/admin/settings/virus-scan` | System admin | [17. Instance settings (system admin)](#tutorial-admin-settings) |
| `/admin/settings/reactions` | System admin | [17. Instance settings (system admin)](#tutorial-admin-settings) |
| `/w/demo/chat` | Workspace member | [18. Project AI chat](#tutorial-project-chat) |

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
- Paste Markdown source as plain text to insert it formatted (headings, lists, tables, code and so on); in comments, headings become bold lines and tables stay as code blocks. Use Ctrl/Cmd+Shift+V to paste it literally.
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

**Archiving a ticket that has children:** a ticket with subtasks can't be archived until you archive or move them. Other child tickets, such as an epic's tasks, are detached and kept; restoring the parent doesn't reattach them. A subtask can be restored only after its parent.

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
- Hidden items are never shown to others, and work from restricted projects or pages you cannot open appears as **Unavailable** instead of showing its title.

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
