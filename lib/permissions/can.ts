import { ForbiddenError, NotFoundError } from "@/lib/errors";

export type WorkspaceRole = "owner" | "member";
export type SpaceAccess = "none" | "view" | "edit" | "admin";

export type Ctx = {
  userId: string;
  memberships: Map<string, WorkspaceRole>;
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
  /** Author/reporter/creator, used by "own only" rules such as issue:delete. */
  ownerId?: string | null;
  space?: SpaceResource;
  /** Pre-resolved effective space access, when the caller already loaded it. */
  spaceAccess?: SpaceAccess;
};

export type Action =
  | "workspace:view"
  | "workspace:manage"
  | "member:invite"
  | "member:remove"
  | "member:role"
  | "project:view"
  | "project:create"
  | "project:update"
  | "project:archive"
  | "label:manage"
  | "space:create"
  | "space:access"
  | "page:view"
  | "page:edit"
  | "issue:view"
  | "issue:create"
  | "issue:edit"
  | "issue:delete"
  | "issue:move"
  | "issue:comment"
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
]);

const MEMBER_ALLOWED: ReadonlySet<Action> = new Set<Action>([
  "workspace:view",
  "project:view",
  "label:manage",
  "issue:view",
  "issue:create",
  "issue:edit",
  "issue:move",
  "issue:comment",
  "comment:create",
  "comment:edit",
  "sprint:create",
  "sprint:manage",
  "sprint:start",
  "sprint:complete",
  "attachment:upload",
  "attachment:download",
  "ai:use",
]);

const VIEW_ACCESS: ReadonlySet<SpaceAccess> = new Set<SpaceAccess>(["view", "edit", "admin"]);
const EDIT_ACCESS: ReadonlySet<SpaceAccess> = new Set<SpaceAccess>(["edit", "admin"]);

/** Workspace owner is always a space admin; otherwise spaceMembers overrides defaultAccess. */
export function effectiveSpaceAccess(ctx: Ctx, resource: Resource): SpaceAccess {
  const role = ctx.memberships.get(resource.workspaceId);
  if (role && isOwnerRole(role)) return "admin";
  if (resource.spaceAccess) return resource.spaceAccess;
  return resource.space?.memberAccess ?? resource.space?.defaultAccess ?? "none";
}

/** Centralized role predicate so services never inline role checks. */
export function isOwnerRole(role: WorkspaceRole): boolean {
  return role === "owner";
}

export function can(ctx: Ctx, action: Action, resource: Resource): boolean {
  const role = ctx.memberships.get(resource.workspaceId);
  if (!role) return false;

  if (OWNER_ONLY.has(action)) return role === "owner";
  if (MEMBER_ALLOWED.has(action)) return true;

  switch (action) {
    case "issue:delete":
    case "comment:delete":
    case "attachment:delete":
      return role === "owner" || resource.ownerId === ctx.userId;
    case "space:access":
      return effectiveSpaceAccess(ctx, resource) === "admin";
    case "page:view":
      return VIEW_ACCESS.has(effectiveSpaceAccess(ctx, resource));
    case "page:edit":
      return EDIT_ACCESS.has(effectiveSpaceAccess(ctx, resource));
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
  if (!can(ctx, action, resource)) {
    throw new ForbiddenError("Forbidden");
  }
}
