# Behavior reference

What the app does in particular situations, and why an action may be refused. For step-by-step instructions, see the [user guide](user-guide.md).

Each entry stands on its own, so the AI assistant can use it without the rest of the file. It covers tickets, sprints, roles and permissions, the wiki, and notifications. The `source` comments name the code each rule comes from; they are not sent to the AI.

[Navigation](#navigation) · [Tickets](#tickets) · [Sprints](#sprints) · [Roles and permissions](#roles-and-permissions) · [Wiki](#wiki) · [Notifications](#notifications)

## Navigation

### Where do workspaces, projects and every app area live?

The left sidenav lists one icon-and-label row per global area — Home, Projects, Wiki, Reports, Day plan, AI chat when enabled, Meetings, Notes and Settings — followed by starred (favourite) projects and the project you are in under **Projects** with their full names. Inside a project only its own row is highlighted. It starts folded to icons, with names in tooltips; the button at the top left opens it. It also folds while an AI chat panel is docked. A docked ticket leaves the navigation as it is. Your avatar at the foot links to the account area, whose sidebar groups Account (View profile, Profile, Security, Workspaces, Notifications), Switch workspace (your workspaces with the current one ticked, then **All workspaces**) and Help (**Feedback**, **Documentation**), with **Log out** at the bottom. Clicking **Workspaces** in the sidenav still highlights the active workspace. In a project area the context sidebar starts with the active sprint's day as one dot per day (capped at 14 dots, with today highlighted), and has no collapse toggle. The top bar shows the workspace name (a link to its home), a `›`, the breadcrumb, the search button, `+ Create` and notifications.

**Also called:** where is settings, where do I switch projects, where do I switch workspaces, sidenav, starred projects, account sidebar.

<!-- source: components/shell/rail.tsx, components/shell/app-shell.tsx, components/shell/project-card.tsx, components/shell/user-menu.tsx, components/shell/nav-items.ts, lib/sprints/day.ts, app/account/layout.tsx -->

## Tickets

### Who can create, edit and delete tickets?

- **Create and edit:** workspace members, project leads and workspace owners who can open the project.
- **Viewers:** can read tickets but cannot change them or comment.
- **Delete (archive):** the ticket's reporter, a project lead or a workspace owner.
- **Restricted project:** people who are not listed cannot see it at all. Workspace owners always can.
- **Archived project:** its tickets cannot be opened or changed until the project is restored.

**Also called:** permission, cannot edit, forbidden, read only.

<!-- source: lib/permissions/can.ts -->

### Why can't I move a blocked ticket to Done?

A ticket is blocked while another ticket that "blocks" it is neither done nor archived. Moving the blocked ticket into any Done status is refused, and the message names the blockers you can see (hidden blockers in restricted projects still count, but are not named).

A project lead or workspace owner can confirm the move anyway, and the override is recorded in the ticket's activity. Otherwise, finish the blocking tickets or remove the link.

Moving between two Done statuses, or to a status that is not Done, is not affected.

**Also called:** blocked, cannot close, dependency, blocker.

<!-- source: lib/tickets/update.ts, lib/tickets/blockers.ts -->

### Why is a status change not allowed?

Each ticket follows a workflow: the one chosen for its project and ticket type, else the one chosen for the project, else the workspace default. The default workflow allows any move, and new statuses are added to it.

A workflow move can have conditions. **Who can move** (assignee, reporter, project lead, workspace owner; any one is enough): other people are not offered the move. **Must be true** (required fields, all subtasks done): the refusal says what is missing. **After the move**: assign someone or add a comment. The same checks apply to the status picker, board, bulk edit, REST API, automations and Git-driven moves. An automated move is judged against the person the rule runs as, and a refusal shows in the rule's run history. Moving to Done past open blockers is still refused.

Workspace owners create and edit workflows under **Settings → Workflows**, and choose each project's workflow in its project settings, for all ticket types or per type. Rules that were set on a ticket type before this screen existed are workflows named after the type, assigned to that type in every project, including new ones.

The board shows a column for every status the project's workflows use, plus any status that still holds a shown ticket. A new ticket with no status asked for starts in the workspace's usual to-do status, or, when the project's workflow lacks it, in the workflow's first to-do status.

When a required value is missing, the ticket page, side panel and board open a dialog and save the values together with the move. Bulk edit and the REST API report the reason instead.

An automation rule cannot be saved with a status that is unknown or archived. A saved rule that names one is marked in the rule list.

**Also called:** workflow, transition not allowed, required field.

<!-- source: lib/tickets/transition-guard.ts, lib/workspaces/workflow-resolve.ts, lib/workspaces/project-statuses.ts -->

### What happens to tickets when a workflow no longer has their status?

When an owner changes a project's workflow, or removes a status from a workflow in use, and tickets are in a status that would be left out, the change is not saved until the owner chooses a new status for each such status. The tickets (including deleted ones that can still be restored) move in the same step and their history records it. This is a reconfiguration: transition conditions, the open-blocker check, automations and notifications do not run. The default workflow always keeps every status, and a workflow assigned to a project cannot be deleted.

**Also called:** move tickets to another status, status mapping, cannot delete workflow.

<!-- source: lib/workspaces/workflow-mapping.ts, lib/workspaces/workflows.ts -->

<!-- source: lib/tickets/update.ts -->

### What happens when a ticket's status changes?

- Moving into a Done status records the resolved time. Moving out of Done clears it.
- The change is added to the ticket's activity.
- Watchers are notified, except the person who made the change.
- Matching automation rules run.

**Also called:** resolved, reopen, notification.

<!-- source: lib/tickets/update.ts -->

### What happens when a ticket is assigned?

Reassigning a ticket (in an edit, not when it is first created) notifies the new assignee and makes them a watcher, unless they assigned it to themselves. The previous assignee is not notified. A deactivated user or someone outside the workspace cannot be assigned.

**Also called:** assignee, owner of a ticket, watch.

<!-- source: lib/tickets/update.ts, lib/tickets/validate.ts -->

### Why does it say the ticket changed while I was editing?

Someone else saved the same ticket after you opened it, so your save was stopped to protect their change. Reload, check what changed and save again.

**Also called:** conflict, lost edit, save failed.

<!-- source: lib/tickets/update.ts -->

### What happens when a ticket is archived?

- A ticket with subtasks that are not archived cannot be archived. Archive or move the subtasks first.
- Other child tickets stay, but lose their parent.
- The ticket leaves its sprint.
- An archived blocker no longer blocks other tickets.

**Also called:** delete ticket, remove, trash.

<!-- source: lib/tickets/archive.ts, lib/tickets/blockers.ts -->

### What happens when an archived ticket is restored?

- It goes back to its sprint, unless that sprint has been completed. Then it goes to the backlog.
- A subtask cannot be restored while its parent is archived. Restore the parent first.
- Another child ticket whose parent is archived comes back without a parent.
- Children detached when you archived a ticket are not reattached.

**Also called:** undo delete, recover.

<!-- source: lib/tickets/restore.ts, lib/tickets/archive.ts -->

### Which ticket can be the parent of another?

The rule depends on the ticket type. Some types cannot have a parent. A subtask must have one. A parent must be in the same project, and a ticket cannot be its own ancestor. You cannot change a ticket's type if its current children would no longer be allowed.

**Also called:** epic, subtask, hierarchy, child ticket.

<!-- source: lib/tickets/validate.ts -->

### Who can move a ticket to another project?

Moving needs editing rights in the source project and creating rights in the target project: in practice a member, lead or owner of both. Project viewers cannot move tickets. Moving a ticket to the project it is already in is refused, and an unknown target project cannot be chosen. Nothing moves if any check fails.

**Also called:** move project, transfer ticket, wrong project.

<!-- source: lib/tickets/move.ts, lib/tickets/lookup.ts, lib/permissions/can.ts -->

### Can I move a subtask on its own?

No. A subtask always moves with its parent. Moving a parent moves its whole subtree of live descendants with it; deleted descendants do not move.

**Also called:** move subtask, subtree, move children.

<!-- source: lib/tickets/move.ts -->

### What happens to the key and hierarchy when a ticket moves projects?

- The ticket keeps its internal identity, so comments, worklogs, watchers, checklists, links and history stay attached.
- It gets a new key with the next free number in the target project, in subtree order: parent first, then descendants. The old key no longer opens anything.
- The moved ticket loses any parent it had in the old project. Its descendants keep their existing parents, so the subtree stays intact.
- The new tickets are placed after the target project's existing tickets in the list order.

**Also called:** new key, renumbered, ticket number changed.

<!-- source: lib/tickets/move.ts -->

### What is cleared or remapped when a ticket moves projects?

- Sprint, release and component are cleared. No matching sprint, release or component is chosen in the new project.
- If the ticket was in a sprint, that sprint's history records it as having left.
- Labels carry over only when the target project has a label with the same name. Other labels are dropped.
- Custom-field values carry over only when the target project has a field with the same key and kind. Other values are dropped.
- Status, type, title, description, priority, estimate, dates, assignee and reporter stay as they are.
- The move is recorded in the ticket's activity in both projects' terms as a project change, once per moved ticket. Watchers are not notified about a move.

**Also called:** loses sprint, labels lost, custom fields, moved ticket.

<!-- source: lib/tickets/move.ts, lib/sprints/history.ts -->

### What can I bulk-change, and can I change several fields at once?

From the list you change one field at a time: status, assignee, priority, sprint, release, component, due date, labels or one custom field. Clearing is possible for assignee, sprint, release, component and due date. Setting labels replaces the whole label set. The API can send several fields in one request; the screen does not.

Moving in bulk means moving tickets into a sprint. It never moves tickets to another project.

**Also called:** bulk edit, mass update, multi-select.

<!-- source: lib/tickets/bulk.ts, lib/tickets/schemas.ts, components/tickets/bulk-selection-bar.tsx -->

### Who can bulk-edit, and what happens if some tickets fail?

You need editing rights in the project. Without them the whole bulk edit is refused and nothing is written. If you can edit, every ticket is tried on its own, in the order you selected, and the result lists each ticket as applied or failed with the reason — a failure never stops the others. Duplicate tickets in the selection, tickets from another project and missing tickets are reported per ticket. The selection is kept when anything failed, so the failures can be retried.

**Also called:** bulk failed, partial success, retry failed.

<!-- source: lib/tickets/bulk.ts -->

### Do bulk edits enforce workflow and blocking rules?

Yes. Each ticket goes through the normal edit rules: configured transitions, required fields and the blocked-ticket guard all apply per ticket. The status list offers only statuses that every selected ticket can move to. Because you change one field at a time on screen, a status change that needs an assignee still fails until the assignee is set, and the result says which fields are missing. There is no "move anyway" override in bulk: a blocked ticket fails its Done change while the rest of the selection still applies. A ticket that would not actually change still counts as applied.

**Also called:** bulk blocked, bulk transition, required field bulk.

<!-- source: lib/tickets/bulk.ts, lib/tickets/update.ts -->

### Who can clone a ticket, and what does the clone copy?

Anyone who can open and create tickets in the project can clone; project viewers cannot. The clone is a new ticket in the same project with the same title, type, priority, description, estimate, start and due dates, release, component, labels, custom-field values and checklist (including which items are done). The assignee is copied only if that person is still an active workspace member; otherwise the clone starts unassigned. A still-open sprint is copied; a completed one is not. Subtasks are not copied: the clone has no children of its own.

**Also called:** duplicate ticket, copy ticket, clone.

<!-- source: lib/tickets/clone.ts, lib/tickets/create.ts -->

### What does a clone reset or skip?

- Status resets to the project's first status, and the clone's reporter is the person who cloned it.
- Comments, attachments, worklogs, activity history and existing links are not copied.
- Everyone who watched the original also watches the clone, with the cloner as reporter and the assignee as assignee; other watchers keep their reason, except the original reporter and assignee become plain watchers.
- After creating, the clone is linked to the original as "relates to". If that link fails, the clone is still kept, just without the link.

**Also called:** clone status, copy comments, duplicate.

<!-- source: lib/tickets/clone.ts, lib/tickets/links.ts -->

### What link relations exist between tickets?

| You choose | Meaning shown on the other ticket |
| --- | --- |
| blocks | is blocked by |
| is blocked by | blocks |
| duplicates | is duplicated by |
| is duplicated by | duplicates |
| relates to | relates to |

"Relates to" is the same either way. Different kinds of link can exist between the same two tickets at the same time.

**Also called:** dependency, duplicate, related ticket, link type.

<!-- source: lib/tickets/links.ts, lib/tickets/types.ts -->

### Who can link or unlink tickets?

Linking and unlinking need editing rights on the ticket you start from and viewing rights on the other ticket. They can be in different projects in the same workspace. The other ticket must exist and not be deleted, and you must be able to open its project; tickets in other workspaces, deleted tickets and tickets in restricted projects you are not listed on look like they do not exist.

**Also called:** link permission, cannot link, cross project link.

<!-- source: lib/tickets/links.ts -->

### Which link requests are refused?

- A ticket cannot link to itself.
- The same link again, or the opposite direction of "blocks" or "duplicates", is refused. Use the existing link, or remove it first.
- "Blocks" links can never form a loop, directly or through a chain, in either wording. Loops through deleted tickets count too, so restoring a ticket cannot recreate one. A shortcut that does not close a loop is allowed.
- "Relates to" and "duplicates" chains have no loop check.

**Also called:** link loop, cycle, dependency loop, already linked.

<!-- source: lib/tickets/links.ts, tests/tickets/link-cycles.test.ts -->

### How do I remove a link, and what happens then?

Removing deletes the one stored link, and both tickets record the removal in their activity. No automation runs for a removal. A ticket stops counting as blocked when its blocker reaches a Done status, is archived, or the link is removed. Links to tickets in restricted projects you cannot open are hidden from your view, even though the link still exists for people who can open both.

**Also called:** unlink, remove dependency, break link.

<!-- source: lib/tickets/links.ts, lib/tickets/read-model-detail.ts, lib/tickets/blockers.ts -->

### Who can comment, edit, pin and close ticket threads?

- **Comment and reply:** members, leads and owners of the project. Project viewers see comments but get no composer or reply button.
- **Edit:** the comment's author, or a workspace owner.
- **Delete:** the author, a project lead or a workspace owner. Replies stay and show a deleted marker.
- **Pin as summary and close anyone's thread:** people who can edit tickets in the project. You can always close and reopen your own threads.
- **Reactions:** anyone who can comment.

**Also called:** comment permission, pin summary, close thread, delete comment.

<!-- source: lib/comments/mutations.ts, lib/comments/shared.ts, lib/permissions/can.ts, components/tickets/comment-thread.tsx -->

### Where do triaged tickets go, and why can't I accept one?

Only tickets created through the API land in triage, and only when the project has its triage queue turned on. Tickets made on screen never queue. Triaged tickets stay out of the normal lists until someone accepts, declines or merges them. If the project requires a priority before accepting, a ticket still on the default Medium priority cannot be accepted until its priority is changed; accepting needs editing rights in the project.

**Also called:** triage queue, intake, accept ticket, stuck in triage.

<!-- source: lib/tickets/triage.ts, lib/tickets/create.ts -->

### What happens when a triaged ticket is merged as a duplicate?

Merging needs delete rights on the triaged ticket (its reporter, a project lead or a workspace owner) — being its triage assignee is not enough. If the triaged ticket has live subtasks, the merge is refused. Otherwise the triaged ticket is linked as a duplicate of the chosen ticket (which may be in another project you can open) and then archived. Declining a triaged ticket archives it the same way.

**Also called:** merge duplicate, triage duplicate, decline ticket.

<!-- source: lib/tickets/triage.ts, lib/tickets/archive.ts, lib/tickets/links.ts -->

## Sprints

### Who can manage sprints?

Workspace members, project leads and workspace owners can create, edit, start and complete sprints in projects they can open. Viewers cannot.

**Also called:** sprint permission.

<!-- source: lib/permissions/can.ts -->

### Why can't I start a sprint?

- The project already has an active sprint. Only one can be active, so complete it first.
- The sprint has already been completed. It cannot be started again.

**Also called:** already active, start sprint failed.

<!-- source: lib/sprints/lifecycle.ts -->

### What happens to unfinished tickets when a sprint is completed?

Tickets in a Done status are recorded as completed in that sprint. All others move to the place you choose: the backlog, another sprint that is not completed, or a new sprint. The sprint's history is kept for reports.

**Also called:** rollover, carry over, incomplete tickets, close sprint.

<!-- source: lib/sprints/lifecycle.ts -->

### Can a sprint be edited or deleted?

- A completed sprint cannot be edited and cannot receive tickets.
- Only a sprint that has not started, and has no tickets, can be deleted. Move its tickets out first.

**Also called:** remove sprint, rename sprint.

<!-- source: lib/sprints/lifecycle.ts, lib/tickets/validate.ts -->

### Do sprints ever start or complete on their own?

Sprints never start automatically. If sprint cycles are turned on for a project, a daily job keeps a planned sprint ready and completes an active sprint after its end date has passed (dates are in UTC). Unfinished tickets move to the next planned sprint, or to the backlog if there is none. An active sprint with no end date is left alone.

**Also called:** cycles, auto complete, recurring sprint.

<!-- source: lib/sprints/cycle.ts -->

## Roles and permissions

### Who is allowed into a workspace?

Only people who are invited and accept, or who set up the workspace as its first owner. There is no public signup. A workspace member is either an owner or a member. Having a system admin account does not, by itself, give access to any workspace.

**Also called:** invite only, join workspace, no signup, membership.

<!-- source: lib/permissions/can.ts, lib/permissions/ctx.ts, lib/workspaces/invites.ts -->

### What can a workspace owner do that a member cannot?

Owners alone can change workspace settings: rename the workspace, manage members and invitations, change roles, and edit statuses, ticket types and workflows. They alone can create projects, manage webhooks and integrations, change storage and AI settings, use project templates, and create or revoke API tokens. Members can read these settings screens but cannot save changes. Creating a project is owner-only, but project leads can administer projects that already exist.

**Also called:** owner only, read only settings, workspace settings.

<!-- source: lib/permissions/can.ts, lib/workspaces/service.ts, app/actions/ai.ts, lib/api/tokens.ts -->

### Why can't the last owner be removed or demoted?

A workspace must always keep at least one owner. Demoting, removing or leaving as the only owner is refused, even when two owners act at the same time. Any other member can leave on their own. Removing a member revokes all their sessions and deletes their saved AI chats and folders in that workspace.

**Also called:** last owner, cannot remove owner, leave workspace.

<!-- source: lib/workspaces/service.ts -->

### What can a system admin do?

A system admin runs the installation from `/admin`: users, workspaces, announcements, upload policies and health. System admins hold no workspace memberships, so inside a workspace they are treated exactly like outsiders — workspace pages look like they do not exist to them. They cannot be invited into a workspace or made its owner. Their privileged actions are recorded in the audit log.

**Also called:** admin plane, system administrator, superuser, /admin.

<!-- source: lib/permissions/ctx.ts, lib/admin/service.ts, lib/workspaces/invites.ts -->

### What happens to a deactivated user?

A deactivated account loses everything at once: all workspaces and the admin plane become inaccessible, and its sessions and API tokens are revoked. Its content stays, attributed to its name, and its memberships are kept. Reactivating restores workspace access, but old sessions and API tokens stay revoked — the person signs in again and is issued new tokens if needed.

**Also called:** disabled account, deactivated, reactivated, logged out everywhere.

<!-- source: lib/permissions/ctx.ts, lib/admin/service.ts -->

### Why does an archived workspace disappear for everyone?

Archiving a workspace (a system admin action) hides it from the rail, direct links and API calls for every member, owners included. Nothing is deleted. Only a system admin can restore it, after which members, tokens and content work as before.

**Also called:** workspace archived, tenant archived, restore workspace.

<!-- source: lib/permissions/ctx.ts, lib/workspaces/service.ts, lib/admin/service.ts -->

### Why do I get "not found" instead of "forbidden"?

If you are not a member of the workspace, or the project is restricted and you are not listed on it, or the project is archived, the app answers as if the thing does not exist. This stops outsiders learning what is in other workspaces. If you are in the workspace but your role does not allow the action, you get "forbidden" instead.

**Also called:** 404, forbidden, access denied, permission denied.

<!-- source: lib/permissions/can.ts -->

### What are the project roles, and how is my role on a project worked out?

Project roles are lead, member and viewer. A workspace owner counts as a lead everywhere. Otherwise your listed role on the project is used; if you are not listed, an open project treats you as a member, while a restricted project gives you no access. A listed viewer stays a viewer even on an open project. Viewers can read but cannot change or comment on tickets.

**Also called:** project lead, member, viewer, effective role.

<!-- source: lib/permissions/can.ts, lib/permissions/ctx.ts -->

### What is a restricted project?

On a restricted project only listed people (and workspace owners) can open it. Everyone else cannot see it in project lists, search, notifications or direct links. Restricting a project needs at least one listed lead. Opening a project again makes it available to every workspace member.

**Also called:** private project, restricted, unlisted.

<!-- source: lib/permissions/can.ts, lib/permissions/project-sql.ts, lib/projects/service.ts, lib/search/service.ts -->

### How do I get access to a restricted project?

Ask for access from the project (a board deep link shows the request form). One pending request per person is kept, with an optional message. Project leads and workspace owners are notified. Approval adds you as a project member — not a viewer — and never downgrades someone who is already a lead. Declining grants nothing. Only leads and owners can decide requests, and a decided request cannot change again.

**Also called:** request access, access request, approve, decline.

<!-- source: lib/projects/access-requests.ts -->

### Who manages a project?

A project lead or workspace owner manages the project: settings, members and their roles, custom fields, components, releases, triage settings, the project icon and chat name, linked wiki spaces, and access requests. Plain members cannot. Labels are the exception: any project member can create, rename and delete labels, but viewers cannot. Anyone who can view the project can see its member list.

On a restricted project the last listed lead cannot be demoted or removed. On an open project the last lead can be, because everyone already has access.

**Also called:** project settings, lead only, manage members.

<!-- source: lib/permissions/can.ts, lib/projects/members.ts, lib/projects/service.ts, lib/projects/fields.ts, lib/projects/components.ts, lib/projects/releases.ts -->

### What happens when a project is archived?

Archiving a project (lead or owner only) makes it read-only and removes it from project lists, the rail, its board, backlog and ticket pages, and search. Its data is kept. A lead or owner can restore it from its settings page, after which it works as before. Creating a new project is a workspace owner action.

**Also called:** archive project, retire project, restore project.

<!-- source: lib/permissions/can.ts, lib/projects/service.ts, lib/search/service.ts, app/w/[ws]/p/[key]/settings/page.tsx -->

### Who can create or change automation rules?

Workspace owners can create workspace-wide rules and rules for any project. A project lead can create and change only rules scoped to a project they lead, can move a rule only between projects they lead, and cannot create workspace-wide rules. Leads see only their own projects' rules, and plain members see none. Saving a rule with a chat-message action requires a workspace owner, even on a led project.

**Also called:** automation permission, rule editor, project lead automation.

<!-- source: lib/permissions/can.ts, lib/automations/scope.ts, lib/automations/service.ts, lib/automations/action-validation.ts -->

### Who can create and revoke API tokens, and what can a token do?

Only a workspace owner, from the app settings (a token itself cannot mint or revoke tokens). The secret is shown once; only its hash is stored. Tokens expire after 90 days and carry read or write scope: read tokens can read, write tokens can also change things. Every request re-checks that the token is unrevoked and that its creator is still an active member of that workspace, and restricted projects stay restricted for token requests. Revoking takes effect immediately.

**Also called:** API token, access token, bearer token, scope.

<!-- source: lib/api/tokens.ts, lib/api/auth.ts, lib/permissions/can.ts -->

### What happens to tokens when a user is deactivated or removed?

Deactivating a user revokes every token they created, permanently: reactivating does not bring them back, so new tokens must be minted. Removing a user from a workspace stops their tokens working in that workspace on the next request, because membership is re-checked every time.

**Also called:** token revoked, deactivated tokens, removed member token.

<!-- source: lib/api/tokens.ts, lib/admin/service.ts -->

### Who can edit or archive a meeting?

Any workspace member can view, create and edit meetings, including outcomes, attendees, agenda and action items — the meeting's project tag is only a label and never limits who can open the meeting. Only a meeting's creator or a workspace owner can archive or restore it. An archived meeting is read-only history until restored. Tagging a meeting with a project requires being able to open that project.

**Also called:** meeting permission, archive meeting, who can edit meeting.

<!-- source: lib/meetings/access.ts, lib/meetings/write.ts, lib/permissions/can.ts -->

### Why can't I book a place for a meeting?

A place holds one meeting at a time, so a booking that overlaps another is refused; one may start the minute the previous one ends. A timed meeting in a place lasts 30 minutes unless you give a length. An all-day meeting holds the place for the whole day in its creator's time zone. An archived place takes no new or moved bookings. Restoring an archived meeting checks the place again. Choose another time or place, or ask the creator of the other booking or a workspace owner to move it.

**Also called:** room clash, double booking, place already booked.

<!-- source: lib/meetings/booking.ts, db/migrations/0071_place_booking_rules.sql -->

### Why can't I move a meeting that has a place?

Only the meeting's creator or a workspace owner can change the date, time, duration or place of a meeting that holds a listed place, or archive it. Other members can still edit the rest. Only workspace owners can add, edit, archive or restore places.

**Also called:** time is greyed out, can't reschedule, manage rooms.

<!-- source: lib/meetings/booking.ts, lib/places/service.ts -->

### Why can't I find a ticket, page or file I know exists?

Search and file downloads follow the underlying access: tickets in restricted or archived projects, pages and spaces you cannot open, and archived pages do not appear. Attachments are checked against their ticket, page or meeting, so a file link alone grants nothing. Meetings are the exception: any workspace member can find meetings, even when tagged with a restricted project.

**Also called:** not in search, missing file, download forbidden.

<!-- source: lib/search/service.ts, lib/attachments/download.ts, lib/permissions/can.ts -->

## Wiki

### How is space access worked out?

Space access levels are none, view, edit and admin. A workspace owner is always a space admin. Otherwise your space member row wins if you have one; failing that, the space default applies, failing that, none. Viewers can read and comment but cannot draft, publish, rename, move, archive or restore pages, change labels, set the owner or verify. Editors can do all of those. Only a workspace owner can create a space; only space admins can change space settings, default access, space membership or archive and restore the space.

**Also called:** space access, default access, space admin, view only space.

<!-- source: lib/permissions/can.ts, lib/wiki/spaces.ts, lib/wiki/shared.ts -->

### What is a page-level restriction?

A page can stop inheriting space access and instead list individual people with view or edit access. When it does, space access no longer counts: a space editor or even a space admin who is not listed cannot open the page at all, and it disappears from the tree, search, recent pages, drafts, labels and backlinks. The workspace owner always reaches every page. Only space admins can change restrictions, and re-inheriting clears the listed people.

**Also called:** restricted page, page ACL, inherit access, hide page.

<!-- source: lib/wiki/page-acl.ts, lib/wiki/shared.ts, lib/permissions/can.ts, lib/wiki/page-visibility.ts, lib/search/service.ts -->

### What happens when a space is archived?

Archiving a space (space admin or owner only) hides it from the wiki home, search, recent pages, drafts and review lists. Its pages are not archived one by one. Restoring the space from its settings brings everything back unchanged.

**Also called:** archive space, hide space, restore space.

<!-- source: lib/wiki/spaces.ts, app/actions/wiki-spaces.ts, lib/search/service.ts -->

### What happens when a page is archived?

Archiving a page needs edit access. The page leaves the tree, search, recent pages, labels and backlinks, and its children surface as top-level pages instead of being archived with it. Its URL still opens with an archived banner, read-only, for people who could open it. Restore it from that banner or from Space settings → Archived pages (space admins only).

**Also called:** archive page, hidden page, restore page.

<!-- source: lib/wiki/pages.ts, lib/wiki/read-model.ts, lib/search/service.ts, components/wiki/page-view.tsx -->

### How do drafts work?

Drafts are private to their author: each person has their own draft per page, autosaved while editing. Other people only see your draft in the History page's draft list, and an editor can publish it from there. Opening the editor resumes your draft if you have one, otherwise it starts from the published page. Discarding deletes only your draft. Nothing is live until someone publishes.

**Also called:** draft, autosave, unsaved changes, resume draft.

<!-- source: lib/wiki/drafts.ts, app/w/[ws]/wiki/[space]/[pageId]/edit/page-editor-client.tsx -->

### What happens when two people publish edits to the same page?

Publishing merges at block level against the version both editors started from. Changes on different blocks combine automatically, and identical changes collapse. If both sides changed the same block differently — including editing a block the other side deleted — the merged page is published with a warning panel for each conflict, showing the current version and your version. If both sides changed the title differently, the current title is kept and the publish is still flagged as a conflict.

To resolve it, open the edited page again: your kept draft contains the merged page with its conflict panels. Fix the panels and publish. Or choose Overwrite in the editor to republish only your original version, discarding the merged one. Publishing someone else's draft follows the same merge, but a conflicting result does not keep that draft.

**Also called:** publish conflict, merge conflict, updated elsewhere, overwrite.

<!-- source: lib/wiki/drafts.ts, lib/wiki/merge.ts, components/wiki/conflict-banner.tsx -->

### What happens to page versions, and how do I restore one?

Every publish creates a new numbered version with its author, time and optional message. Versions are never changed or deleted. Viewing history needs only view access. Restoring an older version needs edit access and copies that version into a brand-new version — history is appended, never rewritten — and points the page at it.

**Also called:** version history, restore version, rollback, old version.

<!-- source: lib/wiki/versions.ts, lib/wiki/drafts.ts -->

### Who can verify a page, and when is it due for review?

The page creator is the default owner; any editor can set or clear the owner (reassigning it does not reset the page's age). Marking verified needs edit access: the quick action sets the next review date 90 days ahead, while "Set review date" lets you pick a date, and leaving that empty means no due date at all. A past date is accepted and immediately counts as review-due.

Clearing verification needs view access plus being the page owner or a space admin. The review queue is for space admins: it lists pages whose review date has passed, or that were never verified and untouched for 90 days, oldest first. A separate radar lists pages neither opened nor touched for 90 days. There is no automatic notification when a verified page's review date passes — see Notifications.

**Also called:** verified badge, review queue, stale page, page owner, review due.

<!-- source: lib/wiki/verification.ts, lib/wiki/verification-state.ts, lib/wiki/stale.ts, components/wiki/page-actions-client.tsx -->

### Who can comment on a wiki page?

Reading comments needs page view access. Commenting needs view access plus the workspace right to comment, so a view-only space user can comment but cannot edit pages, and read-only API tokens cannot comment anywhere. Comments can be anchored to a selection of text and keep pointing at their quote in newer versions when they can. Only the author can edit a comment; delete, close and reopen need the author or a space admin; pinning the summary thread is space-admin only. Replying to a closed thread reopens it.

**Also called:** page comment, inline comment, comment on selection, pin comment.

<!-- source: lib/wiki/page-comments.ts, lib/wiki/page-comment-reads.ts, lib/permissions/can.ts -->

### How do backlinks, labels and ticket chips work?

- **Backlinks** come only from published content. Drafts never create them, and they are rewritten on every publish. A link whose target is deleted, archived or restricted for you shows a state instead of its title.
- **Labels** are separate from page content: editors add and remove them, space admins rename or delete them for the whole space. Labels on restricted pages count only for people who can open those pages.
- **Ticket chips** are taken from published content and re-read live: the title and status you see are current, chips for deleted tickets disappear, and chips in restricted projects show as missing to people who cannot open them.

**Also called:** linked from, mentioned in, label, ticket chip.

<!-- source: lib/wiki/page-links.ts, lib/wiki/labels.ts, lib/wiki/drafts.ts, lib/wiki/read-model.ts -->

## Notifications

### What notification types are there, and who receives each one?

| Type | Who receives it |
| --- | --- |
| assigned | The ticket's new assignee, when assignment changes on an existing ticket |
| mentioned | People @mentioned in content they can open (see below) |
| replied | The author of the comment you replied to |
| commented | Ticket watchers, for a new ticket comment |
| status_changed | Ticket watchers, for a status change |
| page_commented | The page creator and page/space watchers, for a new page comment |
| page_published / page_updated | Page and space watchers, for a first publish or a later publish/restore |
| page_review_due | Only the owner of a stale page (see below) |
| due_soon | Only the assignee of a ticket due today or tomorrow (UTC) |
| role_changed | The person whose project role changed |
| access_requested | Project leads and workspace owners |
| access_decided | The requester, when a request is declined |
| meeting_invited / meeting_rescheduled / meeting_reminder | Meeting attendees (see below) |
| automation | People a rule's notify action targets |

Deactivated users and system admins never receive notifications. Automation notifications are in-app only and are never emailed.

**Also called:** notification types, who gets notified, inbox types.

<!-- source: db/schema/enums.ts, lib/notifications/types.ts, lib/notifications/bus.ts -->

### When am I notified about a ticket assignment?

Only when an existing ticket's assignee changes to you. Being named assignee when a ticket is created, cloned, created by an automation or converted from a meeting action item makes you a watcher but sends no assignment notification. Reassigning the same person, unassigning, and assigning yourself send nothing. The previous assignee is not notified.

**Also called:** assigned notification, new assignee, no assignment email.

<!-- source: lib/tickets/update.ts, lib/tickets/create.ts, lib/tickets/clone.ts -->

### When am I notified about a mention?

- **Ticket descriptions:** editor mentions added by this edit (or any mention on creation). Re-saving the same mention, or removing one, notifies nobody.
- **Ticket and page comments:** `@name` or `@email` of an active workspace member, when the comment is posted or the mention is newly added by editing. Only people who can open the ticket or page are notified, and the author never is. A format that does not resolve to a member mentions nobody.
- **Wiki publishes:** editor mentions newly added versus the previous version, again only for people who can open the page. They are not also notified as watchers for that publish.

The person who made the change is not notified about their own mention.

**Also called:** mention notification, @mention, tagged.

<!-- source: lib/mentions.ts, lib/comments/mutations.ts, lib/wiki/page-comments.ts, lib/wiki/drafts.ts -->

### When am I notified about ticket and page comments?

One notice per person, in this order: mentioned people get "mentioned"; on a reply, the parent comment's author gets "replied" (on tickets this applies even if you also mentioned them, and replying to your own comment notifies you); remaining ticket watchers get "commented". On wiki pages the parent author and then the page creator get "page_commented" instead, unless already notified, and remaining page and space watchers who can still open the page get "page_commented" too. Authors are excluded, except for the ticket self-reply case above. Commenting on a ticket subscribes you to it as a commenter, and visible mentioned people are subscribed too, so you will hear about future comments. Commenting on a page does not subscribe you to the page.

Edits notify only newly mentioned people. Deletes, reactions, closing, reopening, pinning and unpinning send no notifications, and deleting a comment does not retract notices already sent.

**Also called:** comment notification, replied, commented, thread notification.

<!-- source: lib/comments/mutations.ts, lib/comments/shared.ts, lib/wiki/page-comments.ts, lib/wiki/watch.ts -->

### When does a ticket status change notify me?

When a ticket's status actually changes, every current watcher except the changer is notified. The assignee and reporter are included only because they normally watch the ticket; unwatching stops status notices. Moving a ticket between statuses in the same category still notifies. Creating a ticket sends no status notification.

**Also called:** status notification, watcher notification, updated ticket.

<!-- source: lib/tickets/update.ts, lib/notifications/bus.ts -->

### Watching tickets and pages: who hears what?

Watching a ticket means hearing about its comments and status changes. Reporters, assignees, mentioned people and commenters watch automatically; watching manually adds the same notices. Nobody is told when someone else starts or stops watching. Page and space watchers hear about publishes and restores, re-checked against their page access at send time: losing access stops notices immediately. Restoring a page version notifies watchers but does not re-notify mentions.

**Also called:** watch, watcher, subscribe, page watcher, space watcher.

<!-- source: lib/tickets/update.ts, lib/wiki/watch.ts, lib/wiki/drafts.ts, lib/wiki/versions.ts -->

### Who hears about access requests and project role changes?

A new access request notifies the project's leads and the workspace owners — not plain members, and not a second time for a duplicate pending request. Declining notifies the requester. Approving adds the requester as a project member and notifies them through the normal role-change notice when a membership row is actually added; if they already had access, no separate notice is needed.

Any actual project role change (add, change, remove, role presets, primary-lead changes) notifies only the person whose role changed. Setting the same role again, toggling restricted on or off by itself, and creating a project send nothing.

**Also called:** access requested, role changed, project role notification.

<!-- source: lib/projects/access-requests.ts, lib/projects/members.ts, lib/projects/service.ts -->

### When do meeting invitations and reminders notify attendees?

- **Invite:** attendees when a meeting is created, and only newly added attendees when it is edited. Removed attendees hear nothing.
- **Reschedule:** current attendees when the meeting date or start time actually changes. Title, location, duration and other edits alone send nothing, and newly added attendees are not sent a second reschedule notice.
- **Reminder:** every attendee, including the organiser, shortly before a timed meeting, or at 8am in their own timezone for all-day meetings. One reminder per attendee per meeting slot; rescheduling re-arms it. Repeated invites and reschedules within 10 minutes fold into a single inbox row.

**Also called:** meeting invite, rescheduled, meeting reminder.

<!-- source: lib/meetings/notify.ts, lib/meetings/write.ts, worker.js -->

### What are due-soon alerts and stale-page nudges?

- **Due soon:** once a day, the assignee of an open ticket due today or tomorrow (UTC) is notified, once per due date. Changing the due date can alert again under the new date.
- **Page review due:** the owner of a page that has been untouched and unviewed for 90 days is nudged, at most once a week for that page. It does not fire merely because a verified page's review date passed — that only appears in the review queue. A space admin or the page owner can also send the same nudge manually. A page with no owner is skipped.

**Also called:** due soon, overdue reminder, stale nudge, page review due.

<!-- source: lib/feeds/due-alerts.ts, lib/wiki/stale.ts -->

### What do automation rules notify?

A rule's notify action sends an in-app notification to the people it targets (a chosen user, the assignee, the reporter or all watchers who can view the ticket). It is never emailed. The notification is attributed to the rule's actor, and there is no actor exclusion: someone can notify themselves through a rule. Other automation actions notify only through the normal paths above (for example, an automation that assigns a ticket sends the assignment notice).

**Also called:** automation notification, rule notify, in-app only.

<!-- source: lib/automations/actions.ts, lib/notifications/types.ts -->

### How do the bell, inbox, snooze and archive work?

The bell shows the workspace unread count (capped at "9+") and the five most recent notifications; clicking a notification marks it read and opens it. New notifications arrive live over SSE, with a polling fallback, and a missed ping never loses one. The inbox is ordered mentions and assignments first, then unread, then newest, with All, Unread, Mentions, Snoozed and Archived views.

Marking read clears any snooze but does not unarchive. Snoozing hides a notification from All, Unread and Mentions until the chosen time (at most 30 days), then it returns. Archiving always clears the snooze: archived items appear only under Archived and do not count as unread. Unarchiving returns the item without its snooze.

**Also called:** bell, inbox, snooze, archive notification, mark read.

<!-- source: lib/notifications/service.ts, lib/notifications/snooze.ts, lib/notifications/realtime.ts, app/actions/notifications.ts -->

### When does email arrive immediately, and when is it batched into the daily digest?

By default notifications are also emailed right away by the worker. Turning on the daily digest instead holds them for one batched email per workspace at 8am in your timezone (set on your Profile); already-read items are dropped from the digest rather than emailed. People watching at least 10 tickets have their ticket-comment watcher emails batched into the 8am digest even without turning the digest on, while other types still arrive immediately. Delivery is retried by background jobs, and a failed send is retried later rather than lost.

Automation notifications are never emailed. Deactivated users and system admins receive no email (a sender may still be holding queued mail from before, which is cleared at the next pass).

**Also called:** email notification, daily digest, 8am digest, heavy watcher, mail.

<!-- source: lib/notifications/bus.ts, lib/notifications/digest.ts, worker.js -->

### Why might I miss a notification I expect?

- You turned that type off for both in-app and email. Turning in-app off alone does not remove the inbox row while email is on.
- You are the person who acted (most producers exclude the actor, with the exceptions noted above).
- You lost access to the project or page: notices are hidden in the inbox and never emailed, even if the row was created earlier.
- Nothing actually changed: same assignee, same status, same mention, or an edit that only touches other fields sends nothing.
- The notice is about a comment edit, reaction, pin, close or delete: those send nothing except newly added mentions.
- The digest dropped it because you had already read it, or it was batched as a heavy watcher.

There is no per-type mute beyond the preference matrix: turning a type fully off (both channels) is the equivalent.

**Also called:** missing notification, no email, did not get notified, muted.

<!-- source: lib/notifications/bus.ts, lib/notifications/service.ts, lib/notifications/digest.ts -->

### What never sends a notification?

Editing a ticket's title, priority, type, parent, sprint, release, component, estimate, labels or custom fields; unassigning; comment edits (except new mentions), deletes, reactions, pins and thread closing; saving a draft, renaming or archiving a page, verifying a page, watching or unwatching; and meeting edits other than adding attendees or changing the date or start. Watching someone else, or being subscribed by someone else, never notifies the subscriber.

**Also called:** no notification, silent change, quiet edit.

<!-- source: lib/tickets/update.ts, lib/comments/mutations.ts, lib/wiki/page-comments.ts, lib/wiki/drafts.ts, lib/meetings/write.ts -->

## Integrations and Git sync

### Who can connect GitHub/GitLab for two-way sync, and what does it do?

Workspace owners only, in **Settings → Webhooks → Two-way Git sync**. A GitHub connection stores only the server-wide GitHub App's installation id for this workspace (the App's id, private key and API URL are server environment, never per-workspace, and the operator lists in `GITHUB_APP_INSTALLATIONS` which workspace may use which installation); a GitLab connection stores an encrypted project/group access token plus the instance base URL. Mapping a repository (`owner/repo`, or a full GitLab project path) to a project then enables three things: ticket branch creation from the mapped repository, one "Linked to `<KEY>`: <ticket link>" comment per linked PR/MR (key and link only — never the ticket title), and PR/MR backfill. Members cannot create connections or mappings, and other-workspace users get "not found".

**Also called:** connect github, gitlab token, two-way sync, repository mapping.

<!-- source: lib/integrations/connections.ts, lib/integrations/sync.ts -->

### When does Agile comment on a pull request, and when does backfill run automations?

The comment is posted in the background, only on a PR/MR whose host matches the connection, once per PR/MR the first time a webhook event links it to a ticket in a mapped repository; the claim is recorded on the link, so redeliveries and retries never comment twice, and a failed post releases the claim for the next event. Backfill (the **Backfill PRs** button, run by the `git.backfill` worker job) lists open PRs/MRs and ones closed or merged in the last 30 days and stores them like webhook events — but it deliberately fires no automations and posts no comments, so a first sync never rewrites statuses. Branch creation is idempotent: pressing it again when the branch exists links it and reports "already exists". The copy-branch-command button always remains as a fallback when no repository is mapped.

**Also called:** pr comment, backfill, sync pull requests, create branch button.

<!-- source: lib/integrations/sync.ts, lib/integrations/backfill.ts, app/api/jobs/git-backfill/route.ts -->

### Which GitLab hosts can Agile reach on a private network?

Only exact hosts named by the operator in `GITLAB_PRIVATE_HOSTS` (server environment; workspace owners cannot change it, and it opens private access for GitLab connections only — not for AI URLs, webhooks or anything else). Link-local and cloud-metadata addresses stay blocked even for allowlisted hosts, public hosts must use HTTPS, and a custom CA bundle can be supplied with `GITLAB_CA_CERT` (certificate checks stay on). Private self-hosted instances additionally need Agile reachable from GitLab for incoming webhooks, and GitLab must allow local-network webhooks when Agile is private.

**Also called:** self-hosted gitlab private, gitlab allowlist, custom ca, private network gitlab.

<!-- source: lib/integrations/http.ts, lib/integrations/sync.ts, lib/env.ts -->

## Search

### Is search case sensitive?

No. Free-text search, JQL-lite conditions, title/name autocomplete, comment snippets, mention lookups, client-side list filters and automation `contains` conditions all match case-insensitively. Email and display-name mentions, label/sprint/release/component names, custom field text values and ticket keys are folded before comparison. PostgreSQL uses `ilike` with escaped patterns and the `simple` full-text configuration (which lowercases lexemes); CJK and partial-word matching go through the substring path.

**Also called:** case insensitive, uppercase search, lowercase search, ignoring case.

<!-- source: lib/search/service.ts, lib/search/conditions.ts, lib/search/query.ts, lib/comments/mentions.ts, lib/automations/evaluate.ts -->

## Day plan

### Who can see my Day plan day, history and sessions?

Your day view, daily report and range history are always your own: they take no person argument, so there is no way to ask for another member's day or history, and a stray `userId` is ignored. Other members see you only in the Team view, and only what coordination needs: your visible items' labels and links (masked to "Unavailable" when the viewer cannot access the source), whether something is running, and half-hour time slots. Your notes, hidden items and exact session times are never sent to another member's browser — the Team view has its own response type without them, for every viewer including you. To keep an item out of the Team view, hide it. A workspace owner has no override here; nobody can read another person's report.

**Also called:** day plan privacy, who sees my plan, team view visibility, hidden items.

<!-- source: lib/day-plan/reports.ts, lib/day-plan/team.ts, lib/day-plan/day.ts -->

### Are hour totals, durations, exact times or a CSV export available?

No, anywhere — not even in your own views. Day plan shows no totals and no per-item or per-session durations, and offers no CSV export. Times show in half hours: the server rounds a session's start down and its end up to the nearest 30 minutes on the viewer's clock (a short session still shows as one slot), while the stored times stay exact. Running work shows "since 11:00" and a Stop button. Editing a session uses 30-minute steps and saves only the field you changed, so the other stored time keeps its exact instant.

**Also called:** time tracking, hour totals, durations, exact times, CSV export, stop timer.

<!-- source: lib/day-plan/time.ts, lib/day-plan/shared.ts, lib/day-plan/service.ts, components/day-plan/day-plan-running.tsx -->

### What does an optional planned time do, and where does carryover come from?

An item may carry a planned start and end in half hours, snapped outward to 30 minutes on your clock and stored as real instants (the database requires both or neither, with the end after the start). Planned items appear on the team timeline as dashed blocks, unlike started work, and in the team list's Now/Next/Done sections. The list also shows invited meetings that are not hidden. Past days show Done or Not finished, never Now or Next. A planned time is shown to every viewer in their own timezone and belongs to whichever day it falls on there; an item without a planned time stays on the calendar date you picked, and the Team view says so. Planned times are shared on purpose — hiding the item is the way to keep one out. Carryover comes from the last day that had a plan, not only yesterday (Friday's unfinished items are offered on Monday), and a blocker carries over with its item. A timer still running stays on your own page for today, even past the 12-hour cap, so you can stop it. The Team tab of Day plan opens on the list with you first; a toggle switches to the timeline, which can be zoomed.

**Also called:** planned time, schedule, what am I doing next, carryover, team list.

<!-- source: db/schema/day-plan.ts, lib/day-plan/service.ts, lib/day-plan/reports.ts, lib/day-plan/team.ts, components/day-plan/team-view.tsx -->

### Can I add plain text, see suggestions, and mark a blocker?

Yes. A plain-text item (such as "support rotation") is stored with its words on the item itself, needs no source, and can be timed, planned, hidden or blocked like any other item; adding the same words twice plans them twice. A blocker is a flag with a short reason (up to 200 characters) that the team can see in the Team view, unlike your private note; hiding the item keeps the blocker out too. The database requires text exactly on plain-text items and a reason exactly while blocked.

**Also called:** text item, support rotation, suggestions, blocker, blocked reason.

<!-- source: lib/day-plan/service.ts, lib/day-plan/team.ts, db/schema/day-plan.ts -->

### How do repeating meetings work?

A new meeting can repeat daily, weekly or monthly, ending on a date or after a number of meetings, 104 at most. It keeps its local time in the creator's time zone. Editing asks whether to change this meeting only or this and following ones. Only what you changed is carried forward, and outcomes stay with the meeting you edited. Moving the date for following meetings restarts the pattern from the new date. Room clashes list every affected date and nothing is saved.

**Also called:** recurring meeting, weekly meeting, series, cancel a series.

<!-- source: lib/meetings/recurrence.ts, lib/meetings/series-write.ts, db/schema/meetings.ts -->

### How do I see when a colleague is free?

Pick them in the meetings calendar to see their meetings and leave, or open **People** to compare up to 8 members' days side by side. In the meeting form, selected attendees who already have a meeting at that time show **Busy**, and those away show **On leave**. It is a warning only. Leave is whole days, and you can only add or remove your own, on the People page.

**Also called:** availability, free time, holiday, vacation, out of office, my calendar.

<!-- source: lib/people/availability.ts, lib/people/leave.ts -->
