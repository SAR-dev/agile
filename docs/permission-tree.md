# Permission tree: what each user can do

This is the complete decision tree for authorization in Agile, derived from the code rather than described informally. **Source of truth:** `lib/permissions/can.ts`, `lib/permissions/ctx.ts`, `db/migrations/0037_admin_no_memberships.sql`, `lib/api/auth.ts`, `lib/feedback/access.ts`, and `app/admin/_guard.ts`.

There are two disjoint planes: the **system plane** (`/admin`, installation operation) and the **tenant plane** (workspaces, projects, tickets, wiki). A system admin holds no memberships, so the system role never opens a workspace.

## Decision tree

Every tenant request resolves a `Ctx` (`lib/permissions/ctx.ts:16-92`) and then passes through `assertCan()` (`lib/permissions/can.ts:285-296`). `assertCan` deliberately distinguishes **404 Not found** (the resource is invisible) from **403 Forbidden** (visible, but the role is insufficient).

```mermaid
flowchart TD
    START(["Request: session cookie or Bearer API token"]) --> AUTH{"Valid session<br/>and not mfaPending?"}
    AUTH -- No --> LOGIN["Not authenticated<br/>redirect /login or /login/2fa"]
    AUTH -- Yes --> DEACT{"users.deactivated_at<br/>set?"}
    DEACT -- Yes --> EMPTY["Empty Ctx: no memberships<br/>sessions and API tokens revoked"]
    DEACT -- No --> TOKEN{"Bearer API token?"}

    TOKEN -- Yes --> SCOPE{"scopeAllows(action)?<br/>read actions: read or write<br/>all others: write"}
    SCOPE -- No --> FORBID403["403 Forbidden"]
    SCOPE -- Yes --> CONFINE["Ctx confined to<br/>apiWorkspaceId only"]
    CONFINE --> SYSROLE

    TOKEN -- No --> SYSROLE{"users.system_role?"}
    SYSROLE -- admin --> ADMIN["System plane: /admin allowed<br/>lib/admin/service.ts, requireAdminPage()"]
    ADMIN --> ADMINMEM["Tenant plane: loadCtxForUser strips memberships<br/>DB triggers forbid admin memberships"]
    ADMINMEM --> NF404

    SYSROLE -- user --> MEMBERS{"memberships row for<br/>this workspace,<br/>and workspace not archived?"}
    MEMBERS -- No --> NF404["404 Not found<br/>existence is not revealed"]
    MEMBERS -- Yes --> ROLE{"memberships.role"}

    ROLE -- owner --> OWNERCTX["Workspace owner<br/>implicit project lead<br/>space access = admin"]
    ROLE -- member --> PROJECTQ{"Resource has<br/>projectId?"}

    OWNERCTX --> PROJECTQ
    PROJECTQ -- No --> WSACTION{"Action category?"}
    PROJECTQ -- Yes --> EFFROLE{"effectiveProjectRole<br/>(can.ts:214-223)"}

    EFFROLE --> R1["Owner = lead; listed project_members<br/>= lead/member/viewer"]
    R1 --> RESTRICT{"Project restricted?<br/>(projects.restricted = true)"}
    RESTRICT -- "Yes, not listed" --> NF404
    RESTRICT -- "No → member" --> VIEWERCHK
    RESTRICT -- "Yes, listed" --> VIEWERCHK
    R1 --> VIEWERCHK{"Effective project role"}

    VIEWERCHK -- viewer --> VIEWACT{"Action in<br/>PROJECT_VIEW_ACTIONS?<br/>project:view, ticket:view,<br/>page:view, attachment:download"}
    VIEWACT -- Yes --> ALLOW["Allowed"]
    VIEWACT -- No --> FORBID403

    VIEWERCHK -- lead --> LEADRULES["Lead extras: project:members,<br/>project:update, project:archive,<br/>ticket:overrideBlocked,<br/>automation:manage,<br/>delete any ticket/comment/attachment"]
    VIEWERCHK -- member --> MEMBERRULES["MEMBER_ALLOWED actions;<br/>deletes only own rows"]
    LEADRULES --> WSACTION
    MEMBERRULES --> WSACTION

    WSACTION -- "owner:manage, member:invite/remove/role,<br/>project:create/update/archive, space:create" --> OWNERONLY{"role = owner?"}
    OWNERONLY -- Yes --> ALLOW
    OWNERONLY -- No --> FORBID403

    WSACTION -- "ticket:delete, comment:delete,<br/>attachment:delete" --> DELETECHK{"role = owner,<br/>project lead, or<br/>resource.ownerId = caller?"}
    DELETECHK -- Yes --> ALLOW
    DELETECHK -- No --> FORBID403

    WSACTION -- "space:access" --> SPACEADM{"effectiveSpaceAccess = admin?"}
    SPACEADM -- Yes --> ALLOW
    SPACEADM -- No --> FORBID403

    WSACTION -- "page:view" --> PAGEVIEW{"effectivePageAccess in<br/>view / edit / admin?"}
    PAGEVIEW -- Yes --> ALLOW
    PAGEVIEW -- No --> FORBID403

    WSACTION -- "page:edit" --> PAGEEDIT{"effectivePageAccess in<br/>edit / admin?"}
    PAGEEDIT -- Yes --> ALLOW
    PAGEEDIT -- No --> FORBID403

    WSACTION -- "MEMBER_ALLOWED<br/>(19 actions)" --> ALLOW
    WSACTION -- "Other" --> FORBID403

    WSACTION -.-> WIKI["Wiki access resolution:<br/>owner = admin; else pageAccess<br/>if restricted, else<br/>space.memberAccess ?? space.defaultAccess"]
```

### How access is resolved

1. **Context loading** (`lib/permissions/ctx.ts`):
   - Deactivated account → empty memberships, project roles and restricted-project set.
   - `system_role = admin` → empty memberships, `systemRole: "admin"`. Even a leftover membership row from before the migration is ignored (`loadCtxForUser` is the second guard; `db/migrations/0037_admin_no_memberships.sql` is the DB backstop).
   - Otherwise → active memberships in **non-archived** workspaces, plus the caller's `project_members` rows and the set of restricted projects (`projects.restricted = true`). Adding or removing `project_members` rows alone does not make a project restricted.
   - `getCtx()` returns `null` when there is no session or `mfa_pending` is true; CLI/actor/feed paths call `loadCtxForUser(userId)` directly.
2. **API tokens** (`lib/api/auth.ts`, `lib/permissions/can.ts:132-151`): a token is scoped to one workspace (`apiWorkspaceId`) and re-resolves the creator's *current* membership, deactivation and project roles on every request. `read` tokens may perform only the six `READ_ACTIONS`; `write` tokens may perform all actions the underlying user could.
3. **Project roles** (`lib/permissions/can.ts:204-223`): workspace owners are implicit `lead`; on a restricted project only listed users have access; on an unrestricted project every workspace member is treated as `member`. A listed `viewer` sees projects, tickets, pages and attachment downloads but cannot mutate anything.
4. **Wiki access** (`lib/permissions/can.ts:179-196`): workspace owner → `admin`; else pre-resolved `pageAccess` (page restriction) if present, else `space.memberAccess ?? space.defaultAccess`. `page:view` needs `view|edit|admin`; `page:edit` needs `edit|admin`; `space:access` needs `admin`.
5. **Error convention** (`lib/permissions/can.ts:285-296`): no membership in the workspace, or inaccessible restricted project → **404**; insufficient role/space access → **403**.

## Complete capability tree by role

### System plane (only `users.system_role = admin`)

| Permitted | Where | Evidence |
|---|---|---|
| Manage users (deactivate/reactivate, revoke sessions, reset 2FA, set title) | `/admin/users`, `lib/admin/service.ts` | `requireAdminPage()`, `requireAdmin()` |
| Create workspaces, resend setup emails, set owner, quota, archive/restore | `/admin/workspaces` | `lib/admin/service.ts`, `cli.js` |
| Image/video processing, virus scanning, per-project reaction emojis | `/admin/settings/*` | `lib/admin/service.ts`, `app/actions/admin.ts` |
| Announcements, health, audit log | `/admin/*` | `app/admin/_guard.ts` |
| Feedback board: delete any post/reply, set status | `/feedback` | `lib/feedback/access.ts:4-15` |
| CLI bootstrap: `promote-admin`, `demote-admin`, `admin-memberships`, `set-owner`, `remove-admin-memberships`, `setup-admin-2fa` | server CLI | `cli.js` |

**Never permitted in the tenant plane:** opening any workspace, project, ticket, comment, wiki page, attachment, API token or feed — admins get 404 everywhere outside `/admin` (`lib/permissions/ctx.ts:36-48`).

### Tenant plane — workspace roles

| Action | Owner | Member | Evidence (`can.ts`) |
|---|---|---|---|
| `workspace:view`, `project:view`, `ticket:view`, `ticket:create`, `ticket:edit`, `ticket:move`, `ticket:comment`, `comment:create`, `comment:edit`, `sprint:create`, `sprint:manage`, `sprint:start`, `sprint:complete`, `attachment:upload`, `attachment:download`, `meeting:view`, `meeting:edit`, `ai:use` | yes | yes | `MEMBER_ALLOWED:108-130` |
| `workspace:manage`, `member:invite`, `member:remove`, `member:role`, `project:create`, `project:update`, `project:archive`, `space:create`, `place:manage` | yes | no | `OWNER_ONLY:97-106` |
| `ticket:overrideBlocked` (confirm Done past blockers) | yes (or project lead) | no | `:245-247,264-265` |
| `automation:manage` | yes (all rules) | project `lead` only, for that project's rules | `:250-251,266` |
| `ticket:delete`, `comment:delete`, `attachment:delete` | yes (any) | own only (or project lead on project-scoped resources) | `:248-250,266-269` |
| `label:manage` | yes | yes (workspace-level) | `MEMBER_ALLOWED:111` |
| `space:access` (space settings) | yes (space admin) | only space `admin` | `:270-271` |
| `page:view` | yes (all pages) | `view\|edit\|admin` on space or page grant | `:272-273` |
| `page:edit` | yes (all pages) | `edit\|admin` on space or page grant | `:274-275` |
| `project:members`, `project:update`, `project:archive` | yes (implicit lead) | listed project `lead` only | `:240-242` |

### Tenant plane — effective project role (for project-scoped resources)

| Effective role | How you get it | Permitted beyond base member rights | Denied |
|---|---|---|---|
| `lead` | Workspace owner, or listed with `role = "lead"` in `project_members` | `project:members`, `project:update`, `project:archive`, `ticket:overrideBlocked`, `automation:manage`, delete others' tickets/comments/attachments | Owner-only workspace actions (unless also workspace owner) |
| `member` | Listed `member` on a restricted project, or any member of an unrestricted project | `MEMBER_ALLOWED`, own-only deletes | Lead-only actions |
| `viewer` | Listed `viewer` in `project_members` | `PROJECT_VIEW_ACTIONS`: `project:view`, `ticket:view`, `page:view`, `attachment:download` | Every mutation (`can.ts:239`) |
| `null` (invisible) | Not listed on a restricted project | Nothing — `assertCan` throws **404** | Everything |

> Note: Declining or merging a ticket in triage archives it, so both require `ticket:delete` (`lib/tickets/triage.ts`). Accept and snooze need only `ticket:edit`.

### Wiki space and page access (for non-owner members)

| Effective access | `page:view` | `page:edit` | `space:access` |
|---|---|---|---|
| `none` | no | no | no |
| `view` | yes | no | no |
| `edit` | yes | yes | no |
| `admin` | yes | yes | yes |

Resolution order: workspace owner → `admin`; else `pageAccess` when the page has `inheritSpaceAccess = false` and a grant row; else `space_members.memberAccess`; else `spaces.defaultAccess` (`can.ts:179-196`, `lib/wiki/shared.ts`).

### API token scopes

| Scope | Permitted actions | Denied |
|---|---|---|
| `read` | `workspace:view`, `project:view`, `ticket:view`, `page:view`, `attachment:download`, `meeting:view` | every other action |
| `write` | all actions the token creator's current membership allows | actions outside `apiWorkspaceId`, or after creator removal/deactivation |

### Non-workspace exception: `/feedback`

`/feedback` belongs to no workspace, so `can()` does not apply (`lib/feedback/access.ts:4-15`): any signed-in user reads, posts, replies and votes; the author or a system admin may delete a post/reply; only a system admin may set status.

## Explicit non-permissions and guardrails

- **Archived workspaces** are absent from `ctx.memberships` for everyone, including workspace owners and system admins; restoring one is a system-plane action (`lib/permissions/ctx.ts:52-60`).
- **System admins cannot be invited or made workspace owners** (`lib/workspaces/invites.ts:40-47`, `lib/admin/service.ts`, `lib/auth/invites.ts`, `cli.js`); triggers `memberships_no_system_admin` and `users_no_member_promotion` enforce this in Postgres.
- **Deactivated accounts** have empty contexts across all paths: web sessions, API tokens, automation actors, feeds and integrations (`lib/permissions/ctx.ts:26-34`).
- **Automations** run as their creator/actor and are disabled with `actor_left` / `actor_deactivated` / `actor_no_access` when that actor loses access (`lib/automations/actor.ts`).
- **Notifications** carry workspace content; system admins receive none (`lib/notifications/bus.ts`).
