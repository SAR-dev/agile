# 03 — Authorization and tenancy

Authorization is built around **one helper**, `can()` / `assertCan()` in `lib/permissions/can.ts`, and **two disjoint planes**. Every tenant read and every mutation passes through a `Ctx` built from the current session or API token. The complete code-derived decision tree and capability tables live in [`docs/permission-tree.md`](../permission-tree.md); this part explains the mechanics and why they hold.

```mermaid
flowchart TB
    subgraph System["System plane — /admin, lib/admin/*"]
        SA["users.system_role = 'admin'<br/>CLI-granted only, audit-logged in admin_audit"]
        SA --> S1["Users: deactivate, revoke sessions, reset 2FA, set title"]
        SA --> S2["Workspaces: create, owner, quota, archive/restore"]
        SA --> S3["Instance: image/video policy, ClamAV, announcements, health, audit"]
    end
    subgraph Tenant["Tenant plane — /w/[ws]/**"]
        O["owner"] --> O1["workspace:manage, invites, roles,<br/>project:create/archive, space:create,<br/>implicit project lead, space admin"]
        M["member"] --> M1["MEMBER_ALLOWED (18 actions)<br/>own-only deletes"]
        PL["project lead"] --> PL1["project:members/update/archive,<br/>automation:manage (project),<br/>ticket:overrideBlocked, delete on project"]
        PV["project viewer"] --> PV1["project:view, ticket:view,<br/>page:view, attachment:download"]
        SP["space access<br/>none/view/edit/admin"] --> SP1["page:view / page:edit / space:access"]
    end
    SA -. "no memberships<br/>404 in tenant plane" .-> Tenant
```

**The plane separation is strict:** a system admin has no workspace memberships. `loadCtxForUser()` strips memberships for admins, and Postgres triggers `memberships_no_system_admin` and `users_no_member_promotion` prevent the two planes from ever overlapping. Admin promotion and demotion are CLI-only (`cli.js promote-admin` / `demote-admin`); there is no HTTP or UI path.

## Building the `Ctx`

`lib/permissions/ctx.ts` (`getCtx()` / `loadCtxForUser()`) assembles the context on every request:

| `Ctx` field | Source | Meaning |
| --- | --- | --- |
| `userId` | Verified session or API token creator | Actor id |
| `memberships` | `memberships` joined to **non-archived** `workspaces` | `owner` or `member` per workspace |
| `projectRoles` | `project_members` rows for this user | `lead` / `member` / `viewer` per listed project (honored on open projects too) |
| `restrictedProjects` | Projects in the caller's workspaces with `projects.restricted = true` | Distinguishes "unlisted on a restricted project" from "unrestricted project" |
| `archivedProjectIds` | Archived projects | Hidden and read-only except `project:restore` |
| `systemRole` | `users.system_role` | `user` or `admin` (system plane only) |
| `apiTokenId`, `apiWorkspaceId`, `apiScopes` | `lib/api/auth.ts` | Present only for Bearer token requests |

A deactivated account gets **empty** memberships, project roles and restricted-project sets on every path (web session, API token, automation actor, feed, integration). An archived workspace is absent from `memberships` for everyone, owners and admins included; restoration is a system-plane action.

`defineAction()` (`app/actions/_define.ts`) calls `requireCtx()`, which returns `null` if there is no verified session or `mfa_pending` is true.

## The 37 actions

```mermaid
flowchart LR
    WS["Workspace & members<br/>workspace:view · workspace:manage<br/>member:invite · member:remove · member:role"]
    PR["Projects<br/>project:view · project:create<br/>project:members · project:update<br/>project:archive · project:restore"]
    TK["Tickets<br/>ticket:view · ticket:create · ticket:edit<br/>ticket:delete · ticket:move · ticket:comment<br/>ticket:overrideBlocked"]
    CM["Comments<br/>comment:create · comment:edit · comment:delete"]
    SP["Sprints & labels<br/>sprint:create · sprint:manage<br/>sprint:start · sprint:complete · label:manage"]
    AT["Attachments<br/>attachment:upload · attachment:download · attachment:delete"]
    WK["Wiki<br/>space:create · space:access<br/>page:view · page:edit"]
    MT["Meetings & AI<br/>meeting:view · meeting:edit · ai:use"]
    AU["Automation<br/>automation:manage"]
```

**Meetings are workspace-level**: `meeting:view` and `meeting:edit` are intentionally never given a `projectId`, because the optional project tag is a filter, not an access boundary.

## Decision sequence in `assertCan()`

```mermaid
flowchart TD
    Start(["assertCan(ctx, action, resource)"]) --> WS{"ctx.memberships has<br/>resource.workspaceId?"}
    WS -- No --> NF["404 NotFoundError<br/>(never reveal existence)"]
    WS -- Yes --> SCOPE{"scopeAllows(ctx, action)?<br/>read token → 6 READ_ACTIONS<br/>write token → all"}
    SCOPE -- No --> F["403 ForbiddenError"]
    SCOPE -- Yes --> PROJ{"resource.projectId?"}
    PROJ -- Yes --> EPR{"effectiveProjectRole()<br/>owner=lead · listed role<br/>restricted & unlisted=null<br/>else member"}
    EPR -- null --> NF
    EPR -- viewer --> VIEW{"action in<br/>PROJECT_VIEW_ACTIONS?"}
    VIEW -- Yes --> OK["Allowed"]
    VIEW -- No --> F
    EPR -- "lead / member" --> RULES["Project rules:<br/>lead-only settings, automation, blocked override;<br/>delete = owner | lead | resource.ownerId;<br/>else OWNER_ONLY / MEMBER_ALLOWED"]
    RULES --> CHECK{"can() passes?"}
    PROJ -- No --> WSRULES["Workspace rules:<br/>OWNER_ONLY · MEMBER_ALLOWED<br/>delete = owner | resource.ownerId<br/>wiki space/page access"]
    WSRULES --> CHECK
    CHECK -- Yes --> OK
    CHECK -- No --> F
```

### Effective project role

`effectiveProjectRole()` (`can.ts:217-226`) resolves in order:

1. No `projectId` → `null` (not project-scoped).
2. Not a member of the resource's workspace → `null`.
3. Workspace `owner` → implicit `lead`.
4. Caller has a `project_members` row → that listed role (`lead`, `member`, `viewer`).
5. Project is in `ctx.restrictedProjects` (`projects.restricted = true`) and caller is unlisted → `null` (invisible).
6. Otherwise → `member` (all workspace members have access to an unrestricted project).

> **Operational detail:** removing the last listed person from a restricted project does **not** reopen it; the workspace owner must turn the restriction switch off explicitly. Hand-built test contexts with empty `projectRoles`/`restrictedProjects` fall back to unrestricted semantics.

### Wiki space and page access

`effectiveSpaceAccess()` and `effectivePageAccess()` resolve in order:

1. Workspace `owner` → `admin` (every page visible and editable).
2. Pre-resolved `pageAccess` when the page has `inheritSpaceAccess = false` and a grant row → that grant.
3. `space_members.memberAccess` for this user → that grant.
4. `spaces.defaultAccess` → `none` / `view` / `edit` / `admin`.

| Effective access | `page:view` | `page:edit` | `space:access` |
| --- | --- | --- | --- |
| `none` | no | no | no |
| `view` | yes | no | no |
| `edit` | yes | yes | no |
| `admin` | yes | yes | yes |

### 404 vs 403

`assertCan()` distinguishes two denial reasons:

- **404 Not found** — the caller has no membership in the workspace, is listed on no accessible restricted project, or the project is archived. Existence is never revealed.
- **403 Forbidden** — the resource is visible but the role, space access or API token scope is insufficient (for example a `viewer` trying to edit a ticket, or a member trying workspace settings).

**Tenant query scoping rule:** every tenant query joins to the workspace **from the resource row** (for example `tickets → projects → workspaceId`), not from a client-supplied `workspaceId`. There is no `lib/db/scope.ts` shortcut. Authorization tests assert unauthenticated rejection, cross-workspace 404, member/owner behavior and invalid input.

![Workspace members and roles](../screenshots/12-workspace-members.png)
![Project settings with restriction switch and project roles](../screenshots/14-project-settings.png)

## API tokens in the authorization model

`lib/api/auth.ts` authenticates `/api/v1/*` Bearer tokens:

```mermaid
sequenceDiagram
    actor Client as Script / integration
    participant Handler as /api/v1/* route
    participant Auth as lib/api/auth.ts
    participant DB as PostgreSQL
    participant Can as can.ts

    Client->>Handler: Authorization: Bearer 256-bit random token
    Handler->>Auth: verify token
    Auth->>DB: SHA-256 hash → api_tokens row<br/>check expires_at, revoked_at
    Auth->>DB: re-resolve creator's CURRENT<br/>membership, deactivated_at, project roles
    Auth->>Can: Ctx confined to apiWorkspaceId + apiScopes
    Can->>Can: scopeAllows(): read → 6 READ_ACTIONS<br/>write → all actions user can do
    alt denied
        Can-->>Client: 401 / 403 / 404
    else allowed
        Handler->>DB: workspace-scoped operation (rate limit 300/min)
        DB-->>Client: JSON response
    end
```

Tokens are 256-bit random values stored only as SHA-256 hashes, shown once on creation, expire after 90 days, are created/revoked with `workspace:manage`, are audit-logged and are rate-limited to 300 requests/minute. Because the creator's membership is re-resolved on every request, removing or deactivating the creator kills the token immediately.

## Database backstops and non-workspace exceptions

Triggers enforce invariants that application code must not accidentally break:

| Trigger | Guarantee |
| --- | --- |
| `memberships_no_system_admin`, `users_no_member_promotion` | System admins can never hold workspace memberships |
| `memberships_revoke_access` | Removing a membership revokes project grants, page permissions and watches |
| `page_permissions_revoke_watch` | Revoking page access removes the corresponding watch |

Two paths sit outside `can()` by design:

- **`/admin`** uses `requireAdmin()` / `requireAdminPage()` (`app/admin/_guard.ts`, `lib/admin/service.ts`).
- **`/feedback`** belongs to no workspace; `lib/feedback/access.ts` allows any signed-in user to read/post/reply/vote, authors or system admins to delete, and only system admins to set post status (audit-logged). See [13 — Personal, feedback and system admin](13-personal-feedback-admin.md).

## Next

[04 — Data model and database rules](04-data-model.md) shows how these invariants are stored in PostgreSQL.
