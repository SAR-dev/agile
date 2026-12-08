# User guide

A short walkthrough of the app for people invited to a workspace. For internals, see `architecture.md`; for server setup, see `runbook.md`.

## Getting access

The home page at `/` is a public overview of the product with a **Sign in** button; signed-in people skip it and land in their workspaces. This is an invitation-only app. There is no "create account" button. A workspace owner sends an invite by email; open the link, confirm the prefilled email address, choose a name and accept. If you already have an account, sign in first and then accept the invite from the link.

## Signing in and security

1. On `/login`, enter the email address on your invite. A six-digit code is sent by email (or use the magic link).
2. Enter the code on `/login/code`. Codes expire after 10 minutes and allow five attempts; use **Resend** after the cooldown if needed.
3. If two-factor authentication is enabled, enter the TOTP code or a recovery code on `/login/2fa`.
4. Under **Account → Security** you can set up 2FA, regenerate recovery codes, review active sessions and sign out other devices. Disabling 2FA requires a fresh code.

Unknown email addresses get the same response as known ones — the app deliberately does not reveal who has an account.

## Finding your way around

The left rail switches between Home, Issues (projects), Wiki and Notifications, with a **System admin** section shown only to admins. The second sidebar changes with the area and shows starred projects/spaces, project sections (Board, Backlog, Issues, Epics, Sprints, Settings) or the wiki page tree. The top bar has breadcrumbs, search (`⌘K`), **+ Create**, the notification bell and your avatar.

Useful keys: `C` create an issue, `/` or `⌘K` search, `G B` board, `G I` issues, `G W` wiki, `E` edit the description, `?` list shortcuts, `Esc` close a dialog or panel.

## Issues

- **Create** from the top bar, a project page, the board's `+ Create`, or `C`. Pick the project, type, summary and description. Press `Ctrl/⌘+Enter` in the summary to create.
- **Description** is rich text: headings, lists, task lists, quotes, code, tables, links and inline images. Paste or drop images to attach them; they are stored as attachments, not remote image URLs. Edits are kept locally until you press **Save**, and a save against a newer version warns instead of overwriting someone else's change.
- **Fields** on the right: status, assignee, priority, type, sprint, estimate, labels, due date, parent and watchers. Inline editors save immediately with a confirmation toast.
- **Attachments** can be dropped anywhere on the issue page or added from the attachment box. Pasted/dropped files upload with a progress indicator; failed uploads can be retried or cancelled. Image attachments have a preview and a delete button.
- **Comments** support one level of replies, `@mentions`, reactions and attached files. `Ctrl/⌘+Enter` submits. Mentions notify the mentioned person and add them as a watcher.
- **Links** relate issues as blocks / is blocked by / relates to / duplicates / is duplicated by. Blocked issues show a badge on cards and rows.
- **Watchers** receive notifications about changes; use the eye button in the header to watch or unwatch.

Subtasks inherit their parent's sprint unless you choose another. Deleting an issue is a soft delete; its activity history remains.

## Boards, backlog and sprints

- **Board** shows the active sprint in three columns (To do, In progress, Done). Drag a card to change its status; cards show key, title, assignee, priority, points and a blocked badge. Quick filters narrow by assignee, label, type, epic and text.
- **Issues list** is sortable and groupable; use **Columns** to hide fields and **Saved** for built-in filters (My open issues, Blocked, Bugs) or to save your current filter in this browser.
- **Backlog** shows collapsible sprint sections plus the backlog. Drag rows to reorder or move them; fractional ranks keep the order stable.
- **Sprints**: owners and members can create, start and complete sprints. Starting a sprint sets its dates and goal; only one sprint per project can be active. Completion lists unfinished issues and moves them to the backlog, another sprint or a new one, and records sprint history. The sprint report shows committed/completed points, carried-over work, scope changes and a burndown chart.

## Wiki

- A **space** groups pages and has its own access level (none, view, edit, admin). Owners can create spaces, change access and manage members.
- The page tree supports nesting and drag-to-reorder within a space. Pages have a 760px reading column and a table of contents.
- The editor autosaves drafts; **Publish** creates a new version. If someone else published while you were editing, you get a conflict warning and can compare versions before overwriting. Version history supports diff and restore.
- Comments can be attached to selected text (anchored inline comments) or to the page, with replies and resolve. Typing `KEY-42` in page content creates a live issue chip; the issue page shows the page under "Mentioned in".
- Templates, starred spaces and archive/restore are available from the space and page menus.

## Search and shortcuts

The search page and the `⌘K` palette find issues and pages with Postgres full-text search. Typing a full issue key (`ENG-42`) jumps straight to that issue. Filter by project, space, type, status and assignee; wiki pages you cannot access are never shown. The palette also offers jump actions for projects, spaces and boards.

## Notifications and settings

The bell shows unread notifications and links to the inbox; mentions, assignments, replies and status changes generate notifications. Under **Account → Notifications** you choose which events arrive in-app and by email, set a daily digest (batched once a day at 08:00 UTC; the timezone field is not yet used for delivery). Under **Settings** (owners only) you manage members, invites and storage. **Account → Profile** holds your name and avatar.

Project settings cover the project key/name and related configuration; workspace settings are owner-only.

A **system admin** sees every workspace under "Your workspaces", can open any of them, and has five `/admin` sections: Overview, Users, Workspaces, Health and Announcements. There they can deactivate/reactivate users, revoke sessions, reset 2FA (which disables it so the user re-enrolls), archive/restore workspaces, set attachment quotas and publish banner messages. Announcements are `info`, `warning` or `maintenance`, can have an end time, appear only to signed-in users and cannot be dismissed.

Admin roles and 2FA are server-only: `cli.js promote-admin`, `cli.js demote-admin` and `cli.js setup-admin-2fa --email <address> [--reset true]`. A system admin cannot sign in until 2FA has been configured, and cannot demote the last admin.

## Common questions

- **I didn't get a code.** Check spam, wait for the resend cooldown, then use Resend. If 2FA is enabled you will need a second step after the code.
- **A save says the item changed.** Someone edited it after you started. Reload or compare the draft; the app keeps your text rather than silently overwriting.
- **An upload failed.** Retry it from the progress row, or re-drop the file. Files over 25 MB and executable extensions are rejected.
- **A page or space is missing.** Access is filtered by workspace membership and space access; ask an owner if you need access.
