# Pages Plan: What Pages Exist and What Each Shows

Companion to `project-plan.md`. It lists every page (route), who can see it, what it shows, what actions it offers, and which phase builds it. Layout and density follow section 7 of the main plan (light theme, 13px text, 32px rows, Slack-like compactness, Jira-like layouts).

**Conventions**

- Routes use the Next.js App Router. `[ws]` is the workspace slug, `[key]` is a project key such as `ENG`, `KEY-N` is an issue key such as `ENG-42`.
- A resource in a workspace the user does not belong to returns the 404 page, never a "forbidden" page.
- Every list page has three non-happy states: **loading** (skeleton rows), **empty** (one sentence plus one action), **error** (short message plus retry).
- Dialogs and side panels are listed in section 10; they are not separate routes unless stated.

---

## 1. Page Index

| #                               | Page                       | Route                                   | Phase            |
| ------------------------------- | -------------------------- | --------------------------------------- | ---------------- |
| **Auth (public)**               |                            |                                         |                  |
| 1                               | Login: email               | `/login`                                | 1                |
| 2                               | Login: code                | `/login/code`                           | 1                |
| 3                               | Login: two-factor          | `/login/2fa`                            | 1                |
| 4                               | Accept invite              | `/invite/[token]`                       | 1                |
| 5                               | Magic link handler (no UI) | `/auth/magic/[token]`                   | 1                |
| **Account**                     |                            |                                         |                  |
| 6                               | Workspace picker           | `/w`                                    | 2                |
| 7                               | Account: profile           | `/account/profile`                      | 1                |
| 8                               | Account: security          | `/account/security`                     | 1                |
| 9                               | Account: notifications     | `/account/notifications`                | 4                |
| **Workspace**                   |                            |                                         |                  |
| 10                              | Home ("For you")           | `/w/[ws]`                               | 3, extended in 9 |
| 11                              | Projects list              | `/w/[ws]/projects`                      | 2                |
| 12                              | Search results             | `/w/[ws]/search`                        | 9                |
| 13                              | Notifications              | `/w/[ws]/notifications`                 | 4                |
| **Project**                     |                            |                                         |                  |
| 14                              | Board                      | `/w/[ws]/p/[key]/board`                 | 9                |
| 15                              | Backlog                    | `/w/[ws]/p/[key]/backlog`               | 8                |
| 16                              | Issue list                 | `/w/[ws]/p/[key]/issues`                | 3, filters in 9  |
| 17                              | Epics                      | `/w/[ws]/p/[key]/epics`                 | 3                |
| 18                              | Sprints list               | `/w/[ws]/p/[key]/sprints`               | 8                |
| 19                              | Sprint report              | `/w/[ws]/p/[key]/sprints/[id]`          | 8                |
| 20                              | Project settings           | `/w/[ws]/p/[key]/settings`              | 2                |
| 21                              | Issue (full page)          | `/w/[ws]/issues/[KEY-N]`                | 3                |
| **Wiki**                        |                            |                                         |                  |
| 22                              | Wiki home                  | `/w/[ws]/wiki`                          | 7                |
| 23                              | Space overview             | `/w/[ws]/wiki/[space]`                  | 7                |
| 24                              | Page view                  | `/w/[ws]/wiki/[space]/[pageId]`         | 7                |
| 25                              | Page editor                | `/w/[ws]/wiki/[space]/[pageId]/edit`    | 7                |
| 26                              | Page history and diff      | `/w/[ws]/wiki/[space]/[pageId]/history` | 7                |
| 27                              | Space settings             | `/w/[ws]/wiki/[space]/settings`         | 7                |
| **Workspace settings (owners)** |                            |                                         |                  |
| 28                              | General                    | `/w/[ws]/settings`                      | 2                |
| 29                              | Members                    | `/w/[ws]/settings/members`              | 2                |
| 30                              | Invites                    | `/w/[ws]/settings/invites`              | 2                |
| 31                              | AI settings                | `/w/[ws]/settings/ai`                   | 10               |
| 32                              | AI usage                   | `/w/[ws]/settings/ai/usage`             | 10               |
| 33                              | Storage                    | `/w/[ws]/settings/storage`              | 5                |
| **System**                      |                            |                                         |                  |
| 34                              | Not found (404)            | n/a                                     | 2                |
| 35                              | Error (500)                | n/a                                     | 2                |
| 36                              | No workspace access        | `/no-access`                            | 1                |
| 37                              | Maintenance (static)       | served by Caddy                         | 11               |

37 entries (36 real pages, one has no UI). Section 10 lists the dialogs and panels, section 11 the emails.

---

## 2. Navigation Structure

**Far-left rail (48px, dark):** workspace switcher (initials or icon) at the top; then Home, Issues (projects), Wiki, Notifications (with unread dot); at the bottom, account menu (avatar).

**Sidebar (232px, collapsible), changes by area**

- _Home:_ Starred items, Recent.
- _Issues area:_ Starred projects, All projects; inside a project: Board, Backlog, Issues, Epics, Sprints, Settings.
- _Wiki area:_ Spaces list; inside a space: page tree with drag to reorder, "+ Page", Space settings.
- _Settings area:_ General, Members, Invites, AI, AI usage, Storage.

**Top bar (40px):** breadcrumb, search box that opens the command palette (`⌘K`), **+ Create** button, notification bell, avatar.

**Always available:** command palette (go to issue or page, run actions, Ask AI), create-issue dialog (`C`), keyboard shortcut help (`?`).

---

## 3. Auth Pages (public)

### 1. Login: email (`/login`)

- **Shows:** a single centered card: app name, "Sign in", email field, "Continue" button, small note "Access is by invitation only".
- **Actions:** submit email. Response is always "If this email is registered, we sent a code" and continues to the code page.
- **States:** rate-limit message; already signed in redirects to the workspace.
- **Not shown:** no "Create account" or "Sign up" link anywhere.

### 2. Login: code (`/login/code`)

- **Shows:** "Enter the 6-digit code we sent to {email}", six-box code input with auto-advance and paste support, "Resend code" (disabled during the 60-second cooldown, with a countdown), "Use a different email".
- **Actions:** enter code; resend. Magic link in the email lands on the same flow.
- **States:** invalid or expired code (generic message), too many attempts (code locked, ask for a new one).

### 3. Login: two-factor (`/login/2fa`)

- **Shown only** to users with 2FA on, after the email code.
- **Shows:** "Enter the code from your authenticator app" with the same six-box input; link "Use a recovery code" that swaps to a recovery-code text field.
- **Actions:** verify TOTP or recovery code. A recovery code can be used once; after using one, a banner suggests regenerating the set.

### 4. Accept invite (`/invite/[token]`)

- **Shows (new person):** workspace name and icon, "{Inviter} invited you to join {Workspace}", the invited **email (read-only)**, a required **Name** field, "Join workspace" button.
- **Shows (existing user):** same header, then "Sign in with an email code to join"; after the code, the membership is added.
- **Actions:** submit name (1-80 characters, trimmed). On success the user lands in the workspace home.
- **States:** expired, revoked, already used, or invalid link each show a clear message with "Ask the workspace owner for a new invite" and a link to login. Deactivated account shows a generic error.

### 5. Magic link handler (`/auth/magic/[token]`)

- **No UI.** Verifies the token, then redirects to the app (or to `/login/2fa`). On failure it redirects to `/login` with a short message.

---

## 4. Account Pages

### 6. Workspace picker (`/w`)

- **Shows:** list of the user's workspaces (icon, name, role, member count). Skipped automatically when the user has exactly one workspace.
- **Actions:** open a workspace. (No "Create workspace" button; workspaces are created by the server admin.)

### 7. Account: profile (`/account/profile`)

- **Shows:** avatar (upload and remove), **name** (required, editable), email (read-only), timezone, list of workspaces with role and a "Leave workspace" action (blocked for the last owner).
- **Actions:** save profile.

### 8. Account: security (`/account/security`)

- **Two-factor section:** status. If off: "Enable two-factor" starts a wizard (QR code, confirm with a code, then show recovery codes once with Copy and Download). If on: "Regenerate recovery codes" and "Disable" (each needs a fresh code).
- **Sessions section:** table of active sessions (device and browser, IP, last active, "this device" tag) with Revoke per row and "Sign out of all other devices".
- **Login history** (optional, post-MVP).

### 9. Account: notifications (`/account/notifications`)

- **Shows:** a table of notification types (assigned, mentioned, reply, comment on watched issue, status change, page comment) with In-app and Email toggles; email digest setting (off or daily); timezone note for digest time.
- **Actions:** toggle and save automatically with a small "Saved" confirmation.

---

## 5. Workspace Pages

### 10. Home, "For you" (`/w/[ws]`)

- **Shows (stacked, compact sections):**
  - **Assigned to me:** open issues grouped by project, sorted by priority then due date; each row shows type icon, key, title, status, sprint chip.
  - **Mentions and replies:** recent items that need a response.
  - **Active sprints:** one small card per project with sprint name, days left, progress bar (done / total points).
  - **Recently viewed:** issues and wiki pages.
  - **Starred:** projects and spaces.
  - **Recent wiki updates.**
- **Actions:** "Catch me up" (AI summary of what changed since last visit, if enabled), quick create.
- **Empty states:** no projects yet shows "Create your first project" to owners and "Ask an owner to create a project" to members.

### 11. Projects list (`/w/[ws]/projects`)

- **Shows:** table: star, key, name, lead (avatar), active sprint (name and progress), open issues count, last updated. Toggle "Show archived".
- **Actions:** open project (goes to Board), star, **Create project** (owners; dialog with name, key, lead).

### 12. Search results (`/w/[ws]/search?q=`)

- **Shows:** query box, tabs **All / Issues / Pages**, filters (project, space, type, status, assignee, updated date). Issue results: key, title with highlighted snippet, status, assignee, project. Page results: title, space and path, snippet, last editor and date. Key lookup (`ENG-42`) jumps straight to the issue.
- **Actions:** "Ask AI about this" (if enabled), natural-language filter box for issue results.
- **Empty:** "No results" with a hint about spelling or filters.

### 13. Notifications (`/w/[ws]/notifications`)

- **Shows:** tabs **All / Unread / Mentions**, items grouped by day. Each item: actor avatar, short sentence ("Ana mentioned you in ENG-42"), issue or page chip and title, comment excerpt, time, unread dot.
- **Actions:** open item (marks read), mark all read, filter by type, link to notification settings.
- **Empty:** "You're all caught up".

---

## 6. Project Pages

All project pages share a project header (key and name, star) and the sidebar project navigation.

### 14. Board (`/w/[ws]/p/[key]/board`)

- **Toolbar:** active sprint name, dates and days left, sprint goal (tooltip), **Complete sprint** button; quick filters: text search, assignee avatars, label, type, epic, "My issues", "Blocked"; group by none / assignee / epic.
- **Columns:** To do, In progress, Done, each with an issue count and points total, and "+ Create" at the bottom.
- **Card (about 64px):** type icon and key, title (max 2 lines), epic chip, labels, subtask count (3/5), blocked badge, priority icon, points, assignee avatar.
- **Actions:** drag between columns (changes status) and within a column (reorders), click a card to open the issue side panel, inline create.
- **Empty or edge states:** no active sprint shows "No active sprint" with a **Go to backlog** and **Start sprint** action; empty column shows a faint drop zone.

### 15. Backlog (`/w/[ws]/p/[key]/backlog`)

- **Shows:** collapsible sections: the **active sprint**, each **planned sprint** (name, dates, goal, issue count, points, "Start sprint" button), and the **Backlog** (issues without a sprint). Optional left panel of epics to filter by epic.
- **Row (32px):** drag handle, type icon, key, title, epic chip, labels, status lozenge, priority, points, assignee.
- **Actions:** drag issues between sections and reorder, inline create at the bottom of each section, **Create sprint**, rename or delete an empty sprint, multi-select to move several issues, click a row for the issue panel. Start sprint opens the start dialog (with the AI planning assistant if enabled).
- **Empty:** "Backlog is empty" with a create-issue prompt.

### 16. Issue list (`/w/[ws]/p/[key]/issues`)

- **Shows:** filter bar (status, assignee, type, label, sprint, epic, text, created and updated dates, plus natural-language filter with AI), sort, group by, and a table: key, title, type, status, priority, assignee, sprint, points, labels, updated. Saved filters in a dropdown.
- **Actions:** click to open the issue panel, sort, change visible columns, save the current filter, inline create. Bulk actions (assign, label, move to sprint) are optional and can come after the MVP.
- **Empty:** "No issues match these filters" with "Clear filters".

### 17. Epics (`/w/[ws]/p/[key]/epics`)

- **Shows:** list of epics with title, key, status, progress bar (done and total child issues, and points), owner, and an expandable list of child issues.
- **Actions:** create epic, open epic (panel), expand to view children, filter board or backlog by epic.

### 18. Sprints list (`/w/[ws]/p/[key]/sprints`)

- **Shows:** table of sprints (planned, active, completed): name, state, dates, goal, issues, points committed vs completed.
- **Actions:** open the report (completed sprints), go to the backlog to plan, create sprint.

### 19. Sprint report (`/w/[ws]/p/[key]/sprints/[id]`)

- **Shows:** header with name, dates, goal; stat tiles (committed vs completed points, completed vs incomplete issues, carried over); burndown chart (when built); lists of **Completed**, **Not completed** (with where they went: backlog or next sprint), and **Scope changes** (added or removed during the sprint, from the history table); AI-written summary (if enabled).
- **Actions:** "Create retro page" from the wiki template (AI-prefilled), copy link.

### 20. Project settings (`/w/[ws]/p/[key]/settings`)

- **Shows:** **General** (name, key read-only, description, lead), **Labels** (list, add, rename, color, delete), **Sprint defaults** (default length), **Danger zone** (archive project; owners only).
- **Access:** owners edit; members can view labels and add labels.

### 21. Issue, full page (`/w/[ws]/issues/[KEY-N]`)

The same content as the side panel (below), with a wider layout and a breadcrumb: Project > parent epic > parent issue > this issue.

**Content (panel and page)**

- **Header:** type icon and key, **title** (inline edit), actions: Watch, copy link, copy key, "..." menu (delete, convert type, move sprint). A "Blocked" badge when an open blocker exists.
- **AI strip (if enabled):** "Summarize" or TL;DR, "Similar issues", "Suggest breakdown" (epics and stories).
- **Description:** rich editor with @mentions, issue chips, images, tables, task lists.
- **Child issues:** list with progress bar (3/5 done), "Add child".
- **Linked issues:** grouped by type (blocks, is blocked by, relates to, duplicates, is duplicated by), "Link issue".
- **Attachments:** thumbnails and file list with size and uploader; drag and drop.
- **Mentioned in:** wiki pages that reference this issue.
- **Tabs:** **Comments** (default), **Activity** (event log), optional **History**.
- **Comments:** composer with @mention and upload; threaded replies one level deep; hover toolbar (reply, edit, react, delete); edited and deleted markers.
- **Right column (fields):** status, assignee, reporter, priority, type, sprint, estimate (points), labels, due date, parent, created, updated, resolved, watchers.

---

## 7. Wiki Pages

### 22. Wiki home (`/w/[ws]/wiki`)

- **Shows:** space cards (icon, name, description, page count, last updated), "Recently updated pages", "Starred", "My drafts" (unpublished edits).
- **Actions:** open space, star, **Create space** (owners), search the wiki, "Ask AI".

### 23. Space overview (`/w/[ws]/wiki/[space]`)

- **Shows:** left sidebar page tree (drag to reorder and nest), main area: space description, top-level pages as cards, recently updated pages, quick **Create page** with template picker (blank, meeting notes, sprint retro, spec, decision record).
- **Actions:** create page, reorder, open settings (space admins).

### 24. Page view (`/w/[ws]/wiki/[space]/[pageId]`)

- **Shows:** breadcrumb (space > parents), title, meta line (last edited by, date, version number), content in a 760px reading column, optional **outline** on the right, inline comment markers in the margin, issue chips with live status (`ENG-42`), attachments list, page-level comments at the bottom.
- **Actions:** **Edit**, Comment (select text for an inline comment), Star, copy link, History, Move, Archive. AI: page TL;DR, "Explain selection", "Extract action items" (creates issues from a preview).
- **States:** archived page shows a banner with Restore; no edit access hides Edit.

### 25. Page editor (`/w/[ws]/wiki/[space]/[pageId]/edit`)

- **Shows:** title field, slim toolbar (headings, lists, task list, table, code block, callout, image, link, issue chip, mention), editor, "Draft saved" indicator, tree stays visible on the left.
- **Actions:** autosave draft, **Publish** (with optional version message), Discard draft, slash menu (`/`) for blocks and AI actions, paste or drag images, insert templates.
- **Conflict:** if someone published a newer version, a banner explains it and offers "View their version" and "Overwrite" or "Copy my changes".
- **New page:** the same screen with a template picker first.

### 26. Page history and diff (`/w/[ws]/wiki/[space]/[pageId]/history`)

- **Shows:** list of versions (number, author, date, message); selecting two versions shows a side-by-side or inline diff.
- **Actions:** restore a version (creates a new version), copy link to a version.

### 27. Space settings (`/w/[ws]/wiki/[space]/settings`)

- **Shows:** name, key, description, icon; **Access**: default access for workspace members (none, view, edit) and a members table with per-user access (view, edit, admin); **Archived pages** with restore; **Danger zone** (archive space).
- **Access:** space admins and workspace owners.

---

## 8. Workspace Settings (owners only; members see a 404)

### 28. General (`/w/[ws]/settings`)

- **Shows:** workspace name, slug, icon. Note that workspaces are created and deleted by the server admin.

### 29. Members (`/w/[ws]/settings/members`)

- **Shows:** table: avatar and name, email, role, joined date, last active. Filter and search.
- **Actions:** change role (owner or member), remove member (ends their sessions for this workspace), "Invite people" shortcut. The last owner cannot be removed or demoted.

### 30. Invites (`/w/[ws]/settings/invites`)

- **Shows:** tabs **Pending** and **History**. Pending: email, role, invited by, sent date, expires in, actions. History: accepted (who and when), revoked, expired.
- **Actions:** **Invite people** (dialog: paste one or many emails, choose role), resend, revoke, copy invite link (optional). Daily invite cap is shown when close to the limit.

### 31. AI settings (`/w/[ws]/settings/ai`)

- **Shows:** master switch (off by default), the data-sharing notice (which text is sent to the AI provider), per-feature switches (smart create, writing help, summaries, duplicates, breakdown, natural-language filters, Ask, sprint planning, sprint report, meeting actions, page helpers), embeddings switch and indexing status (how many items indexed, "Reindex"), monthly token budget, provider and model status (configured or not, no keys shown).
- **Actions:** toggle features, set budget, start reindex.

### 32. AI usage (`/w/[ws]/settings/ai/usage`)

- **Shows:** this month's tokens against the budget, chart by day, table by feature (requests, tokens, acceptance rate, errors), and optionally by user.

### 33. Storage (`/w/[ws]/settings/storage`)

- **Shows:** total attachment storage used, breakdown by project and by type, list of largest files with uploader and where attached.
- **Actions:** open the file's parent, delete a file.

---

## 9. System Pages

### 34. Not found (404)

- Short message, "Go to home" button. Used for missing pages **and** for anything the user may not access (never reveals existence).

### 35. Error (500)

- "Something went wrong", a reference id for the logs, Retry and Home buttons.

### 36. No workspace access (`/no-access`)

- Shown to a signed-in user with no memberships (for example after being removed): "You're not a member of any workspace. Ask an owner for an invite." and Sign out.

### 37. Maintenance (static)

- A plain static page served by Caddy during deploys or restores: "Back shortly".

---

## 10. Dialogs, Panels and Overlays (not separate routes)

| Overlay                    | Opened from                                                  | Shows                                                                                                                                                          |
| -------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Issue side panel**       | click an issue anywhere (URL keeps `?selected=KEY-N`)        | Full issue content (see page 21), expand to full page                                                                                                          |
| **Create issue**           | `C`, + Create                                                | Project, type, title, description, assignee, priority, labels, sprint, parent, estimate; AI "Smart create" (paste notes), suggested fields, duplicate warnings |
| **Command palette**        | `⌘K`                                                         | Search issues and pages, go to project or space, run actions, **Ask AI** answer with cited sources                                                             |
| **Create project**         | Projects list                                                | Name, key (auto-suggested, editable), lead                                                                                                                     |
| **Link issue**             | issue panel                                                  | Link type dropdown, issue search                                                                                                                               |
| **Start sprint**           | backlog                                                      | Name, dates, goal, AI planning suggestions (capacity and velocity, risks)                                                                                      |
| **Complete sprint**        | board or backlog                                             | Counts of done and unfinished issues, choose destination for unfinished (backlog or a sprint), AI summary preview                                              |
| **Invite people**          | members or invites                                           | Emails (many allowed), role                                                                                                                                    |
| **Create space**           | wiki home                                                    | Name, key, default access                                                                                                                                      |
| **Move page**              | page menu                                                    | Space and parent picker                                                                                                                                        |
| **Inline comment popover** | selected text on a page                                      | Thread, reply box, resolve                                                                                                                                     |
| **Image and file preview** | click an attachment                                          | Lightbox for images, download for files                                                                                                                        |
| **AI preview card**        | any AI action                                                | Suggested text or structure with Accept, Edit, Discard; "AI draft" label                                                                                       |
| **Confirm dialogs**        | delete, archive, remove member, disable 2FA, restore version | Plain description of the effect, destructive button in danger color                                                                                            |
| **Keyboard shortcuts**     | `?`                                                          | List of shortcuts                                                                                                                                              |
| **Toasts**                 | any action                                                   | Short success or error feedback with Undo where possible                                                                                                       |

---

## 11. Emails (rendered with the same templates system)

| Email                      | Sent when                                           | Contains                                                                   |
| -------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------- |
| Login code                 | user requests a code                                | 6-digit code, magic link, expiry (10 minutes), "ignore if this wasn't you" |
| Invite                     | owner invites someone                               | Workspace name, inviter, "Join" button, expiry (7 days)                    |
| Owner setup (bootstrap)    | `cli create-workspace`                              | Same as invite, for the first owner                                        |
| Assigned to you            | issue assigned                                      | Issue key, title, assigner, "Open" button                                  |
| Mentioned                  | @mention in issue, comment, page                    | Excerpt, link                                                              |
| Reply                      | someone replies to your comment                     | Excerpt, link                                                              |
| Watched issue update       | status change or new comment on a watched issue     | Short summary, link                                                        |
| Page comment               | comment on a page you wrote or are mentioned in     | Excerpt, link                                                              |
| Daily digest (optional)    | user chose daily digest                             | Grouped list of the day's notifications                                    |
| Security notices           | 2FA enabled or disabled, recovery codes regenerated | What changed, when, "Wasn't you?" guidance                                 |
| Invite accepted (optional) | invitee joins                                       | Notice to the inviter                                                      |

Every notification email has a link to the notification settings.

---

## 12. Responsive Behaviour

- **Desktop first** (1280px and up is the design target). Between 768 and 1279px the sidebar collapses to icons and the issue panel overlays the content.
- **Phone (under 768px) is supported for reading and light work:** login and invite, notifications, home, issue view with comments, wiki page view, and search. The board scrolls horizontally; drag and drop, backlog planning, and the wiki editor are desktop-only in the MVP.

---

## 13. Build Order by Phase

| Phase | Pages and overlays delivered                                                                                                                                   |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Placeholder home, 404, 500                                                                                                                                     |
| 1     | Login (3 steps), accept invite, magic link, account profile and security, no-access                                                                            |
| 2     | App shell, workspace picker, projects list, create project, project settings (general, labels), workspace settings: general, members, invites, confirm dialogs |
| 3     | Home (basic), issue list, epics, issue panel and full page (fields, description, children, activity), create issue                                             |
| 4     | Comments and replies, mentions, notifications page, account notifications, notification emails                                                                 |
| 5     | Attachments in issue and editor, storage page, lightbox                                                                                                        |
| 6     | Link issue dialog, linked issues section, blocked badge                                                                                                        |
| 7     | All wiki pages (home, space overview, view, editor, history, space settings), inline comments, issue chips                                                     |
| 8     | Backlog, sprints list, start and complete sprint dialogs, sprint report                                                                                        |
| 9     | Board, issue list filters and saved filters, search results, command palette, home extended (active sprints, starred)                                          |
| 10    | AI settings, AI usage, all AI strips and preview cards, Ask in the palette                                                                                     |
| 11    | Maintenance page, empty-state and error-state polish, accessibility pass, keyboard shortcut help                                                               |

---

## 14. Open Questions to Confirm

1. **Project access:** all members see all projects (current plan). Do you need private projects later?
2. **Issue page vs panel:** the plan opens issues in a side panel over the board and list, with a full page available by URL. Is that the preferred default?
3. **Epics page:** kept as its own page. Merge into the backlog's epic panel if you prefer fewer pages.
4. **Project home:** the project root opens the Board. Add a project summary page (recent activity, sprint status) only if you want it.
5. **Reports:** only the sprint report and burndown are planned; velocity and cumulative flow are post-MVP.
6. **Export:** page export (Markdown, PDF) and issue CSV export are not in the MVP.
