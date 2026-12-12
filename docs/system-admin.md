# System admin: two planes, no implicit tenant access

Status: decided 2026-12-12. This document records the problem, the previous
behaviour, and the correct model. The implementation that follows it is the
`fix(admin)` change that removes the implicit tenant access described below.

## Summary

A system admin operates the **installation**. A workspace member works in a
**workspace**. These are two separate planes with two separate sources of
truth, and neither grants the other:

| Plane  | Source of truth                                                | What it controls                                                                                                                                                                |
| ------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| System | `users.system_role = 'admin'`                                  | The `/admin` area and `lib/admin/service.ts`: user administration, workspace lifecycle at instance level (create, archive/restore, quota), announcements, health, the audit log |
| Tenant | `memberships` (+ per-project roles and wiki space/page grants) | Everything inside a workspace: projects, issues, wiki, search, notifications, attachments, API tokens                                                                           |

`system_role` is therefore consulted **only** in the system plane. Tenant
authorization (`lib/permissions/can.ts`) ignores it completely: a system
admin with no membership in a workspace gets _not found_, exactly like any
other outsider; a system admin who _is_ a member gets exactly the rights of
that membership — member stays member, owner stays owner — and restricted
projects, private wiki spaces, and restricted pages apply to them as to
anyone else.

If an operator needs to work in a workspace, a workspace owner invites them
like any other person. They appear in the member list, are counted, can be
removed, and can leave (subject to the last-owner rule).

## Previous behaviour (before this change)

`system_role` and membership were already separate columns, and promotion
(`cli.js promote-admin`) created no membership. A pure system admin was
therefore absent from member lists and membership-based counts. The bug was
in the permission layer, which collapsed the planes:

- `can()` returned `true` and `assertCan()` returned immediately for system
  admins in every workspace.
- `roleIn()` reported system admins as workspace **owner** everywhere;
  `effectiveProjectRole()` made them implicit project **lead**s;
  `effectiveSpaceAccess()`/`effectivePageAccess()` granted wiki **admin**
  on every space and page.
- `listForUser()` returned every workspace labelled `owner`;
  `getBySlugScoped()` opened any workspace including archived ones.
- Issue lists skipped restricted-project filtering because the check is
  `roleIn(...) !== "owner"`.
- `projectViewerIds()` counted system admins as viewers of restricted
  projects; `setWatcher()` exempted them from the listed-user rule.
- API tokens synthesized an `owner` membership for a non-member admin
  (`lib/api/auth.ts`).
- The only audit trail for this cross-tenant access was a deduplicated
  `workspace:view` row when a workspace was opened by slug. Reads of
  issues, wiki pages, and attachments, and all writes, appeared as ordinary
  owner activity.

### Why that was wrong

Restricted projects (`project_members`), wiki spaces with `default_access`
`none`, and restricted pages exist so workspace owners can keep data away
from people who should not see it. The implicit-owner bypass silently
defeated all three: one operator account could read and modify every
tenant's data, with almost no record. It also made behaviour inconsistent —
feeds and automations, which query `ctx.memberships` directly, already
treated a pure admin as a nobody while `can()` treated them as owner.

## The correct flow

### Sign-in

Unchanged: a system admin may sign in with no membership at all
(`findLoginUserByEmail` accepts `system_role = 'admin'`), optionally with
2FA. A pure admin lands on the workspace picker, sees no workspaces, and
uses the System admin link to `/admin`. Ordinary users still need a
membership to sign in.

### System plane (unchanged in scope)

Gated by `isSystemAdmin()` — in `app/admin/_guard.ts` for pages and
`requireAdmin()` in `lib/admin/service.ts` for actions, with every action
written to `admin_audit`:

- deactivate/reactivate users, revoke their sessions, reset their 2FA;
- create a workspace with an owner invite (the admin is not made a member);
- archive/restore a workspace, set its attachment quota — instance-level
  metadata operations that need no membership and no tenant read;
- publish announcements; view health counts and the audit log.

Physical access to the host (the CLI) remains the only way to grant or
revoke the system role itself. There is intentionally no HTTP route for it.

### Tenant plane (system role ignored)

- `can()`/`assertCan()`: decided by membership role, per-project role, and
  space/page access only. Non-members get _not found_ (existence is not
  revealed), members lacking a role get _forbidden_ — same as today.
- `roleIn()`, `isOwnerIn()`, `isVisibleWorkspace()`,
  `effectiveProjectRole()`, `effectiveSpaceAccess()`,
  `effectivePageAccess()`: membership-derived only. No implicit
  owner/lead/admin.
- Workspace listing/opening: memberships only. Archived workspaces are
  hidden from everyone in the tenant plane, admins included; restoring one
  is a system-plane action (`setWorkspaceArchived`).
- Wiki: page access resolution (`lib/wiki/shared.ts`) no longer
  short-circuits for admins; restricted pages require a grant, `none`
  spaces stay closed.
- Watchers/viewers: no admin exemption — a watcher must be a workspace
  member and, on restricted projects, a listed user (or the workspace
  owner).
- API tokens: creating or using a token requires a real membership in the
  token's workspace. Tokens previously minted by a non-member admin stop
  working at auth time once this ships; they must be recreated by a member
  (or the admin must first be invited). This is intentional.
- Account → Workspaces: leaving is available to any member, admins
  included (last-owner rule still applies).

### Break-glass

There is deliberately **no** implicit emergency access. If an operator ever
genuinely needs tenant data (e.g. a support rescue), the supported path is
an explicit, visible, audited membership — invited by the workspace owner,
or granted through the admin plane as a recorded action — not a hidden
bypass in `can()`.

## Implementation inventory

No schema or migration changes: `system_role` and `memberships` already
store the right facts independently.

- `lib/permissions/can.ts` — remove the `adminApplies` branches from
  `can`, `assertCan`, `roleIn`, `isVisibleWorkspace`,
  `effectiveSpaceAccess`, `effectivePageAccess`, `effectiveProjectRole`.
  `isSystemAdmin()` stays for the system plane.
- `lib/permissions/ctx.ts` — archived workspaces are excluded from the
  context for everyone, admins included.
- `lib/workspaces/service.ts` — membership-only `listForUser`,
  `firstWorkspaceForUser`, `ownerCounts`; archived check without admin
  exemption; drop the `logAdminAccess("workspace:view", …)` call.
- `lib/admin/audit.ts` — remove the now-unused `logAdminAccess` helper
  (60-second in-memory dedup) — its only caller was the workspace-open
  path above.
- `lib/wiki/shared.ts` — remove admin short-circuits in `pageAccessOf`
  and `resolvePageAccess`.
- `lib/issues/viewers.ts`, `lib/issues/update.ts` — remove admin viewer /
  watcher exemptions for restricted projects.
- `lib/api/auth.ts` — require a real membership for the token's workspace;
  no synthetic owner membership.
- `app/account/workspaces/page.tsx` — `canLeave` no longer depends on the
  system role.
- Docs and tests that encoded the old bypass are updated to the matrix
  below.

### Verification matrix

| Caller                     | `/admin` | Workspace list           | Open workspace / issue / wiki | Restricted project | `none` wiki space  | API token               |
| -------------------------- | -------- | ------------------------ | ----------------------------- | ------------------ | ------------------ | ----------------------- |
| Pure admin (no membership) | yes      | none                     | not found                     | not found          | not found          | rejected at auth        |
| Admin, member of workspace | yes      | that workspace as member | member rights                 | only if listed     | only with a grant  | if member, scopes apply |
| Admin, owner of workspace  | yes      | that workspace as owner  | owner rights there only       | yes (owner rule)   | admin (owner rule) | yes, scopes apply       |
| Non-admin (unchanged)      | no       | memberships only         | per matrix                    | per matrix         | per matrix         | per matrix              |
