---

name: permissions
description: Authorization rules for the lightweight Jira + wiki project - the single can() helper, workspace scoping, roles (owner, member), wiki space access, and the authorization test pattern. Use this skill whenever you write or change a server action, route handler, query, API endpoint, background job, search, file download, notification, or anything that reads or writes data belonging to a workspace, project, ticket, comment, page or attachment, even if it looks like a read-only change.
---

# Permissions

Most serious bugs in multi-tenant apps are missing authorization checks. This project avoids them with one rule: **every data access goes through the session context and `can()`**, and every query is scoped to the user's workspace.

## Model

- Workspace roles: `owner` and `member` (`memberships.role`). All members can see all projects in the workspace (MVP).
- Wiki spaces add their own access: `none | view | edit | admin`. Resolve in this order: workspace owner is always admin; else a row in `space_members`; else `spaces.default_access`.
- A user with no membership in a workspace has no access to anything in it — system admins (`users.system_role = admin`) included, and they hold no memberships at all. The system role governs only the installation-wide admin plane (`/admin`, `lib/admin/service.ts`); tenant authorization is membership-derived for everyone. The split is enforced in three layers: `loadCtxForUser()` strips memberships for admins (a leftover row is ignored, not honoured), every entry point that would create the overlap refuses (invites, invite acceptance, workspace creation with an admin owner, Jira-import author creation, `cli.js promote-admin`), and the DB triggers `memberships_no_system_admin` / `users_no_member_promotion` (`db/migrations/0037_admin_no_memberships.sql`; existing rows are cleared with `cli.js admin-memberships` / `set-owner` / `remove-admin-memberships`, or **Set owner** in `/admin/workspaces`) raise a check violation on anything that slips past the app. Scoped reads must key off `ctx.memberships`, never a raw user id (`listForUser` is the example).
- Use `roleIn()`, `isOwnerIn()` and `isVisibleWorkspace()` from `can.ts` for scoping decisions. Archived workspaces are filtered from the tenant context for everyone; restoring one is a system-plane action. Privileged admin actions go through `lib/admin/service.ts` and are written to `admin_audit`.

## Core helpers (`lib/permissions`)

```ts
type Ctx = {
  userId: string;
  memberships: Map<workspaceId, "owner" | "member">;
  systemRole?: "user" | "admin"; // getCtx() always sets it
};

can(ctx, action, resource): boolean
assertCan(ctx, action, resource): void   // throws NotFoundError or ForbiddenError (see below)
```

- `getCtx()` loads the session and memberships once per request (skip sessions with `mfa_pending`).
- Resolve the **workspace from the resource itself** (ticket → project → workspace), never from a client-supplied workspace id or slug alone.

## Default matrix (change here and in tests together)

| Action                                                         | Owner            | Member                   |
| -------------------------------------------------------------- | ---------------- | ------------------------ |
| Manage workspace settings                                      | yes              | no                       |
| Invite, remove members, change roles                           | yes              | no                       |
| Create, archive, edit project settings                         | yes              | no                       |
| Create and edit tickets, labels, links, watchers                | yes              | yes                      |
| Delete (soft) an ticket                                         | yes              | own reported tickets only |
| Create sprints, start and complete sprints, move tickets        | yes              | yes                      |
| Comment, edit own comment, react                               | yes              | yes                      |
| Delete a comment                                               | any              | own only                 |
| Upload and download attachments on accessible tickets and pages | yes              | yes                      |
| Create a space, change space access                            | yes              | space admin only         |
| View pages                                                     | per space access | per space access         |
| Edit pages and page comments                                   | per space access | per space access         |

A system admin holds no membership anywhere, so in the tenant plane they always get **not found** — exactly like an outsider; the system role adds nothing there (the feedback board below is not tenant data). Per-project system settings (reaction emojis) are edited from `/admin`, not from tenant pages. Admin-only UI is gated by `app/admin/_guard.ts`, not by a `can()` action.

## The feedback board (the exception)

`/feedback` belongs to no workspace, so `can()` does not apply. Use `lib/feedback/access.ts`: any signed-in user reads, posts, replies and votes (`signedInOnly`); `assertCanDelete` allows the author or a system admin; `assertCanSetStatus` allows system admins only. A photo that is not yet posted is visible to its uploader alone. Do not copy this pattern for anything that holds workspace data.

## The access flow for every action

1. Parse input (Zod).
2. `const ctx = await getCtx()`; reject if there is no valid session.
3. Load the target resource by id **joined to its workspace**, then `assertCan(ctx, action, resource)`.
4. Perform the change inside a transaction when it writes more than one row.
5. Write the activity event or notification last.

## Not found vs forbidden

- If the resource belongs to a workspace the user is not a member of, or does not exist: return **not found**. Do not reveal that it exists.
- If the user is in the workspace but lacks the role or space access: return **forbidden**.

## Scoping queries

- Join tenant tables through `projects.workspace_id` and call `assertCan()` before returning data (see `lib/wiki/service.ts`); do not write a bare `where id = ?` on tenant tables. There are no `ticketsInWorkspace()`/`pagesVisibleTo()` helpers.
- Lists, search, notifications, mentions autocomplete, activity feeds, the command palette must all be filtered by workspace and, for the wiki, by space access.
- Pre-signed file URLs are issued only after an access check on the parent ticket or page, and expire in minutes.
- Background jobs carry the ids they need and re-check access (or use a scope stored when the job was created) rather than trusting stale payloads.

Invite resend is rate limited per owner in addition to the membership check.

## IDOR checklist (review before finishing any endpoint)

- Is there any id from the client (ticket, project, comment, attachment, label, sprint, user) that I load without checking its workspace?
- If two ids are sent together (ticket and sprint, ticket and label, parent and child), do I verify they belong to the same project or workspace?
- Does a response include data from another workspace or an inaccessible space (names, counts, titles in search or notifications)?
- Does it still work correctly for a deactivated user or one removed from the workspace?

## Required tests

Use the five-case pattern in the `testing` skill for every action: unauthenticated, other workspace (not found, no change), member as per matrix, owner, invalid input. Add cross-reference tests for paired ids (a label from project A cannot be attached to an ticket in project B).

## Do not

- Do authorization only in the UI (hiding a button is not a check).
- Use client-provided role or workspace values as truth.
- Create a second permission helper or inline `if (role === "owner")` checks; extend `can()` instead.
- Return different errors that reveal whether a resource exists in another workspace.
- Skip checks for "internal" endpoints, jobs, or CLI-triggered paths that handle user data.
