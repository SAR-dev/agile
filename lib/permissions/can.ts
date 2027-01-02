import { ForbiddenError, NotFoundError } from "@/lib/errors";

export type WorkspaceRole = "owner" | "member";
export type SpaceAccess = "none" | "view" | "edit" | "admin";
export type SystemRole = "user" | "admin";

export type ApiScope = "read" | "write";

export type ProjectRole = "lead" | "member" | "viewer";

export type Ctx = {
  userId: string;
  memberships: Map<string, WorkspaceRole>;
  /**
   * Per-project memberships loaded with the context (roadmap Phase 11):
   * the caller's own rows by project id, plus the set of restricted projects
   * (`projects.restricted`) in the caller's workspaces. Required:
   * absence used to mean "unrestricted", which let hand-built contexts
   * silently bypass restricted projects. Test shims pass empty collections
   * for the legacy unrestricted semantics.
   */
  projectRoles: Map<string, ProjectRole>;
  restrictedProjects: ReadonlySet<string>;
  /** Archived projects are hidden and read-only; restoration is a dedicated action. */
  archivedProjectIds?: ReadonlySet<string>;
  /** Always set by getCtx(); optional only for hand-built test contexts. */
  systemRole?: SystemRole;
  /**
   * Set when the request authenticated with an API token (roadmap Phase 7):
   * the context is confined to `apiWorkspaceId` and every action is checked
   * against `apiScopes` (`read` actions need read-or-write, the rest write).
   */
  apiTokenId?: string;
  apiWorkspaceId?: string;
  apiScopes?: ApiScope[];
};

/** Access information for a wiki space, resolved by a workspace-scoped query. */
export type SpaceResource = {
  defaultAccess: SpaceAccess;
  /** Row from `spaceMembers` for the current user, when one exists. */
  memberAccess?: SpaceAccess | null;
};

/** A resource always carries the workspace it belongs to (never trusted from the client alone). */
export type Resource = {
  workspaceId: string;
  /** Set for project-scoped resources; enables per-project role checks (Phase 11). */
  projectId?: string;
  /** Author/reporter/creator, used by "own only" rules such as ticket:delete. */
  ownerId?: string | null;
  space?: SpaceResource;
  /** Pre-resolved effective space access, when the caller already loaded it. */
  spaceAccess?: SpaceAccess;
  /**
   * Pre-resolved effective page access (space access refined by a page restriction).
   * When set, `page:view`/`page:edit` use it instead of the space access.
   */
  pageAccess?: SpaceAccess;
};

export type Action =
  | "workspace:view"
  | "workspace:manage"
  | "member:invite"
  | "member:remove"
  | "member:role"
  | "project:view"
  | "project:create"
  | "project:members"
  | "project:update"
  | "project:archive"
  | "project:restore"
  | "automation:manage"
  | "label:manage"
  | "space:create"
  | "space:access"
  | "page:view"
  | "page:edit"
  | "ticket:view"
  | "ticket:create"
  | "ticket:edit"
  | "ticket:delete"
  | "ticket:move"
  | "ticket:comment"
  | "ticket:overrideBlocked"
  | "comment:create"
  | "comment:edit"
  | "comment:delete"
  | "sprint:create"
  | "sprint:manage"
  | "sprint:start"
  | "sprint:complete"
  | "attachment:upload"
  | "attachment:download"
  | "attachment:delete"
  | "meeting:view"
  | "meeting:edit"
  | "place:manage"
  | "ai:use";

const OWNER_ONLY: ReadonlySet<Action> = new Set<Action>([
  "workspace:manage",
  "member:invite",
  "member:remove",
  "member:role",
  "project:create",
  "project:update",
  "project:archive",
  "space:create",
  "place:manage",
]);

const MEMBER_ALLOWED: ReadonlySet<Action> = new Set<Action>([
  "workspace:view",
  "project:view",
  "label:manage",
  "ticket:view",
  "ticket:create",
  "ai:use",
  "ticket:edit",
  "ticket:move",
  "ticket:comment",
  "comment:create",
  "comment:edit",
  "sprint:create",
  "sprint:manage",
  "sprint:start",
  "sprint:complete",
  "attachment:upload",
  "attachment:download",
  // Meetings are workspace-level: any member may see and edit them. The optional project tag
  // is a filter, never an access boundary, so these checks are never given a projectId.
  "meeting:view",
  "meeting:edit",
]);

/** Actions a read-scoped API token may perform; everything else needs `write`. */
const READ_ACTIONS: ReadonlySet<Action> = new Set<Action>([
  "workspace:view",
  "project:view",
  "ticket:view",
  "page:view",
  "attachment:download",
  "meeting:view",
]);

/**
 * API-token scope check. Session contexts (no token id) are unrestricted.
 * A write token can also read; a read token can never mutate.
 */
export function scopeAllows(ctx: Ctx, action: Action): boolean {
  if (!ctx.apiTokenId) return true;
  const scopes = ctx.apiScopes ?? [];
  if (READ_ACTIONS.has(action)) return scopes.includes("read") || scopes.includes("write");
  return scopes.includes("write");
}

const VIEW_ACCESS: ReadonlySet<SpaceAccess> = new Set<SpaceAccess>(["view", "edit", "admin"]);
const EDIT_ACCESS: ReadonlySet<SpaceAccess> = new Set<SpaceAccess>(["edit", "admin"]);

/**
 * Whether the caller operates the whole installation. System-plane only
 * (`/admin`, `lib/admin/service.ts`): it grants no tenant access — workspace
 * rights come solely from memberships, for admins exactly as for anyone
 * else.
 */
export function isSystemAdmin(ctx: Ctx): boolean {
  return ctx.systemRole === "admin";
}

/** Workspace role for scoping decisions, from membership only. */
export function roleIn(ctx: Ctx, workspaceId: string): WorkspaceRole | undefined {
  return ctx.memberships.get(workspaceId);
}

export function isOwnerIn(ctx: Ctx, workspaceId: string): boolean {
  return isOwnerRole(roleIn(ctx, workspaceId));
}

export function isVisibleWorkspace(ctx: Ctx, workspaceId: string): boolean {
  return ctx.memberships.has(workspaceId);
}

/** Workspace owner is always a space admin; otherwise spaceMembers overrides defaultAccess. */
export function effectiveSpaceAccess(ctx: Ctx, resource: Resource): SpaceAccess {
  const role = roleIn(ctx, resource.workspaceId);
  if (role && isOwnerRole(role)) return "admin";
  if (resource.spaceAccess) return resource.spaceAccess;
  return resource.space?.memberAccess ?? resource.space?.defaultAccess ?? "none";
}

/**
 * Effective access to one page: the pre-resolved `pageAccess` when the caller
 * loaded it (page restrictions applied), otherwise the space access. Workspace
 * owners always reach every page.
 */
export function effectivePageAccess(ctx: Ctx, resource: Resource): SpaceAccess {
  const role = roleIn(ctx, resource.workspaceId);
  if (role && isOwnerRole(role)) return "admin";
  return resource.pageAccess ?? effectiveSpaceAccess(ctx, resource);
}

/** Centralized role predicate so services never inline role checks. */
export function isOwnerRole(role: WorkspaceRole | undefined): boolean {
  return role === "owner";
}

/** Actions any effective project role (incl. viewer) may perform. */
const PROJECT_VIEW_ACTIONS: ReadonlySet<Action> = new Set<Action>(["project:view", "ticket:view", "page:view", "attachment:download"]);

/**
 * Effective per-project role (roadmap Phase 11), or null when the caller has
 * no access to the project: workspace owners are implicit leads; listed users
 * get their listed role; on a restricted project (`projects.restricted`)
 * unlisted users have no access, otherwise they are project members. Hand-built contexts without the loaded caches
 * fall back to unrestricted semantics.
 */
export function effectiveProjectRole(ctx: Ctx, resource: Resource): ProjectRole | null {
  if (!resource.projectId) return null;
  const role = ctx.memberships.get(resource.workspaceId);
  if (!role) return null;
  if (role === "owner") return "lead";
  const listed = ctx.projectRoles?.get(resource.projectId);
  if (listed) return listed;
  if (ctx.restrictedProjects?.has(resource.projectId)) return null;
  return "member";
}

/** True when the caller is a project lead (workspace owner or listed lead) — settings UIs gate on this. */
export function isProjectLead(ctx: Ctx, workspaceId: string, projectId: string): boolean {
  return effectiveProjectRole(ctx, { workspaceId, projectId }) === "lead";
}

export function can(ctx: Ctx, action: Action, resource: Resource): boolean {
  // Archived projects expose no actions except restoration from their settings page.
  if (resource.projectId && ctx.archivedProjectIds?.has(resource.projectId) && action !== "project:restore") return false;
  if (!scopeAllows(ctx, action)) return false;
  const role = ctx.memberships.get(resource.workspaceId);
  if (!role) return false;

  if (resource.projectId) {
    const eff = effectiveProjectRole(ctx, resource);
    if (!eff) return false;
    if (PROJECT_VIEW_ACTIONS.has(action)) return true;
    if (eff === "viewer") return false;
    if (action === "project:members" || action === "project:update" || action === "project:archive" || action === "project:restore") {
      return eff === "lead";
    }
    // Enforced blocking: only a project lead (workspace owners are implicit
    // leads) may hand-confirm a move to Done past open blockers.
    if (action === "ticket:overrideBlocked" || action === "automation:manage") {
      return eff === "lead";
    }
    if (action === "ticket:delete" || action === "comment:delete" || action === "attachment:delete") {
      return role === "owner" || eff === "lead" || resource.ownerId === ctx.userId;
    }
    if (action === "space:access" || action === "page:edit") {
      // Not project-scoped actions; fall through to the space logic below.
    } else if (OWNER_ONLY.has(action)) {
      return role === "owner";
    } else if (MEMBER_ALLOWED.has(action)) {
      return true;
    }
  }

  // Workspace-wide rules remain owner-only; project leads get scoped access above.
  if (action === "automation:manage") return role === "owner";
  if (OWNER_ONLY.has(action)) return role === "owner";
  if (MEMBER_ALLOWED.has(action)) return true;

  switch (action) {
    case "ticket:overrideBlocked":
      return role === "owner";
    case "ticket:delete":
    case "comment:delete":
    case "attachment:delete":
      return role === "owner" || resource.ownerId === ctx.userId;
    case "space:access":
      return effectiveSpaceAccess(ctx, resource) === "admin";
    case "page:view":
      return VIEW_ACCESS.has(effectivePageAccess(ctx, resource));
    case "page:edit":
      return EDIT_ACCESS.has(effectivePageAccess(ctx, resource));
    default:
      return false;
  }
}

/**
 * Throws NotFoundError when the resource is in a workspace the user is not in
 * (so its existence is not revealed), and ForbiddenError for role/space failures.
 */
export function assertCan(ctx: Ctx, action: Action, resource: Resource): void {
  if (!ctx.memberships.has(resource.workspaceId)) {
    throw new NotFoundError("Not found");
  }
  // Restricted projects the caller is not listed on are indistinguishable from missing ones.
  if (
    resource.projectId &&
    ((ctx.archivedProjectIds?.has(resource.projectId) && action !== "project:restore") || effectiveProjectRole(ctx, resource) === null)
  ) {
    throw new NotFoundError("Not found");
  }
  if (!can(ctx, action, resource)) {
    throw new ForbiddenError("Forbidden");
  }
}
