# Behavior reference

What the app does in particular situations, and why an action may be refused. For step-by-step instructions, see the [user guide](user-guide.md).

Each section stands on its own, so the AI assistant can use it without the rest of the file. This first version covers tickets and sprints. The `source` comments name the code each rule comes from.

[Tickets](#tickets) · [Sprints](#sprints)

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

A ticket is blocked while another ticket that "blocks" it is neither done nor archived. Moving the blocked ticket into any Done status is refused, and the message names the blockers you can see.

A project lead or workspace owner can confirm the move anyway, and the override is recorded in the ticket's activity. Otherwise, finish the blocking tickets or remove the link.

Moving between two Done statuses, or to a status that is not Done, is not affected.

**Also called:** blocked, cannot close, dependency, blocker.

<!-- source: lib/tickets/update.ts, lib/tickets/blockers.ts -->

### Why is a status change not allowed?

A ticket type can have set transitions. If it has any, a ticket of that type can only move along them. A transition can also require values first: title, description, assignee, start date, due date, estimate or labels. The message lists what is missing.

Types with no transitions can move to any active status.

**Also called:** workflow, transition not allowed, required field.

<!-- source: lib/tickets/update.ts -->

### What happens when a ticket's status changes?

- Moving into a Done status records the resolved time. Moving out of Done clears it.
- The change is added to the ticket's activity.
- Watchers are notified, except the person who made the change.
- Matching automation rules run.

**Also called:** resolved, reopen, notification.

<!-- source: lib/tickets/update.ts -->

### What happens when a ticket is assigned?

The assignee starts watching the ticket and is notified, unless they assigned it to themselves. A deactivated user or someone outside the workspace cannot be assigned.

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
