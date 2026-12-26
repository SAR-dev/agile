import { randomUUID } from "node:crypto";
import { and, count, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { aiChatFolders, aiChats } from "@/db/schema/ai-chat";
import { users } from "@/db/schema/identity";
import { projects } from "@/db/schema/projects";
import { sprints } from "@/db/schema/sprints";
import { memberships, workspaces } from "@/db/schema/workspaces";
import { revokeAllExcept } from "@/lib/auth/session";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, isOwnerRole, roleIn, type WorkspaceRole } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { now } from "@/lib/time";
import { recordDeparture } from "./departure";
import type { MemberRow, WorkspaceRow } from "./types";

/**
 * Workspaces the caller can see. Scoped by `ctx.memberships`, never by a raw
 * user id: a system admin (or anyone else) with a leftover membership row
 * must not appear here, because ctx is the authorization surface
 * (lib/permissions/ctx.ts).
 */
export async function listForUser(ctx: Ctx) {
  const ids = [...ctx.memberships.keys()];
  if (ids.length === 0) return [];
  return db
    .select({
      id: workspaces.id,
      slug: workspaces.slug,
      name: workspaces.name,
      iconKey: workspaces.iconKey,
      role: memberships.role,
      createdAt: workspaces.createdAt,
    })
    .from(memberships)
    .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
    .where(and(inArray(memberships.workspaceId, ids), eq(memberships.userId, ctx.userId), isNull(workspaces.archivedAt)))
    .orderBy(workspaces.name);
}

/** How many owners each workspace has — the profile page refuses to drop the last one. */
export async function ownerCounts(ctx: Ctx, workspaceIds: string[]): Promise<Record<string, number>> {
  // Only count workspaces the caller can actually see, whatever the page passed in.
  const ids = workspaceIds.filter((id) => ctx.memberships.has(id));
  if (ids.length === 0) return {};
  const rows = await db
    .select({ workspaceId: memberships.workspaceId, total: count() })
    .from(memberships)
    .where(and(inArray(memberships.workspaceId, ids), eq(memberships.role, "owner")))
    .groupBy(memberships.workspaceId);
  const counts: Record<string, number> = {};
  for (const id of ids) counts[id] = 0;
  for (const row of rows) counts[row.workspaceId] = Number(row.total);
  return counts;
}

export type WorkspacePickerStats = { projects: number; members: number; activeSprints: number };

/**
 * The summary line under each workspace on the picker: project, member and
 * active-sprint counts, in three grouped queries regardless of how many
 * workspaces are listed. Only workspaces the caller belongs to are counted.
 */
export async function pickerStats(ctx: Ctx, workspaceIds: string[]): Promise<Record<string, WorkspacePickerStats>> {
  const ids = workspaceIds.filter((id) => ctx.memberships.has(id));
  const stats: Record<string, WorkspacePickerStats> = {};
  for (const id of ids) stats[id] = { projects: 0, members: 0, activeSprints: 0 };
  if (ids.length === 0) return stats;

  const [projectRows, memberRows, sprintRows] = await Promise.all([
    db
      .select({ workspaceId: projects.workspaceId, total: count() })
      .from(projects)
      .where(and(inArray(projects.workspaceId, ids), isNull(projects.archivedAt)))
      .groupBy(projects.workspaceId),
    db
      .select({ workspaceId: memberships.workspaceId, total: count() })
      .from(memberships)
      .where(inArray(memberships.workspaceId, ids))
      .groupBy(memberships.workspaceId),
    db
      .select({ workspaceId: projects.workspaceId, total: count() })
      .from(sprints)
      .innerJoin(projects, eq(projects.id, sprints.projectId))
      .where(and(inArray(projects.workspaceId, ids), eq(sprints.state, "active"), isNull(projects.archivedAt)))
      .groupBy(projects.workspaceId),
  ]);
  for (const row of projectRows) {
    const entry = stats[row.workspaceId];
    if (entry) entry.projects = Number(row.total);
  }
  for (const row of memberRows) {
    const entry = stats[row.workspaceId];
    if (entry) entry.members = Number(row.total);
  }
  for (const row of sprintRows) {
    const entry = stats[row.workspaceId];
    if (entry) entry.activeSprints = Number(row.total);
  }
  return stats;
}

/** Same rule as `getBySlugScoped`, for callers that already hold the id (the ticket sheet). */
export async function getByIdScoped(ctx: Ctx, workspaceId: string): Promise<WorkspaceRow & { role: WorkspaceRole }> {
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1);
  if (!workspace || workspace.archivedAt) throw new NotFoundError("Workspace not found");
  assertCan(ctx, "workspace:view", { workspaceId });
  const role = roleIn(ctx, workspaceId);
  return { ...workspace, role: isOwnerRole(role) ? "owner" : "member" };
}

/** A workspace is only visible to its members; callers must not trust a slug alone. */
export async function getBySlugScoped(ctx: Ctx, slug: string): Promise<WorkspaceRow & { role: WorkspaceRole }> {
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.slug, slug)).limit(1);
  if (!workspace || workspace.archivedAt) throw new NotFoundError("Workspace not found");
  assertCan(ctx, "workspace:view", { workspaceId: workspace.id });
  const role = roleIn(ctx, workspace.id);
  return { ...workspace, role: isOwnerRole(role) ? "owner" : "member" };
}

export async function updateSettings(ctx: Ctx, slug: string, input: { name: string; iconKey?: string | null }) {
  const workspace = await getBySlugScoped(ctx, slug);
  assertCan(ctx, "workspace:manage", { workspaceId: workspace.id });
  const [updated] = await db
    .update(workspaces)
    .set({ name: input.name, ...(input.iconKey !== undefined ? { iconKey: input.iconKey } : {}), updatedAt: now() })
    .where(eq(workspaces.id, workspace.id))
    .returning();
  if (!updated) throw new NotFoundError("Workspace not found");
  return updated;
}

export async function listMembers(ctx: Ctx, slug: string): Promise<MemberRow[]> {
  const workspace = await getBySlugScoped(ctx, slug);
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      avatarKey: users.avatarKey,
      role: memberships.role,
      joinedAt: memberships.joinedAt,
      deactivatedAt: users.deactivatedAt,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.workspaceId, workspace.id))
    .orderBy(users.name);
  return rows.map(({ avatarKey, ...row }) => ({ ...row, avatarUrl: avatarSrc(row.id, avatarKey) }));
}

/** Active members matching a name or email substring, for the editor's `@` picker. */
export async function searchMembers(
  ctx: Ctx,
  workspaceId: string,
  query: string,
): Promise<{ id: string; name: string; avatarUrl: string | null }[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const q = query.trim();
  // Matched in the query (not after a LIMIT), so a member beyond the first page is still found.
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await db
    .select({ id: users.id, name: users.name, avatarKey: users.avatarKey })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(
      and(
        eq(memberships.workspaceId, workspaceId),
        isNull(users.deactivatedAt),
        q ? or(ilike(users.name, pattern), ilike(users.email, pattern)) : undefined,
      ),
    )
    .orderBy(users.name)
    .limit(10);
  return rows.map((row) => ({ id: row.id, name: row.name, avatarUrl: avatarSrc(row.id, row.avatarKey) }));
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

async function loadMembership(workspaceId: string, userId: string, executor: Executor = db) {
  const [row] = await executor
    .select()
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)))
    .limit(1);
  if (!row) throw new NotFoundError("Member not found");
  return row;
}

async function assertNotLastOwner(workspaceId: string, userId: string, nextRole: WorkspaceRole, executor: Executor = db): Promise<void> {
  if (isOwnerRole(nextRole)) return;
  const owners = await executor
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.role, "owner")));
  if (owners.length === 1 && owners[0]?.userId === userId) {
    throw new ValidationError("A workspace must keep at least one owner", { userId: "last owner" });
  }
}

/**
 * Runs `work` under a per-workspace advisory lock so the last-owner check
 * and the role change it guards cannot interleave with a concurrent
 * demotion/removal of another owner (write-skew would leave zero owners).
 */
async function withOwnerLock<T>(workspaceId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`workspace-owners:${workspaceId}`}))`);
    return work(tx);
  });
}

export async function changeRole(ctx: Ctx, slug: string, userId: string, role: WorkspaceRole) {
  const workspace = await getBySlugScoped(ctx, slug);
  assertCan(ctx, "member:role", { workspaceId: workspace.id });
  return withOwnerLock(workspace.id, async (tx) => {
    const target = await loadMembership(workspace.id, userId, tx);
    if (target.role === role) return target;
    await assertNotLastOwner(workspace.id, userId, role, tx);
    const [updated] = await tx
      .update(memberships)
      .set({ role })
      .where(and(eq(memberships.workspaceId, workspace.id), eq(memberships.userId, userId)))
      .returning();
    if (!updated) throw new NotFoundError("Member not found");
    return updated;
  });
}

export async function leaveWorkspace(ctx: Ctx, slug: string): Promise<{ workspaceId: string }> {
  const workspace = await getBySlugScoped(ctx, slug);
  await withOwnerLock(workspace.id, async (tx) => {
    await loadMembership(workspace.id, ctx.userId, tx);
    await assertNotLastOwner(workspace.id, ctx.userId, "member", tx);
    await recordDeparture(tx, workspace.id, ctx.userId, ctx.userId);
    await tx.delete(memberships).where(and(eq(memberships.workspaceId, workspace.id), eq(memberships.userId, ctx.userId)));
    // Saved AI chats can quote project data, so they do not outlive the membership.
    await tx.delete(aiChats).where(and(eq(aiChats.workspaceId, workspace.id), eq(aiChats.userId, ctx.userId)));
    await tx.delete(aiChatFolders).where(and(eq(aiChatFolders.workspaceId, workspace.id), eq(aiChatFolders.userId, ctx.userId)));
  });
  return { workspaceId: workspace.id };
}

export async function removeMember(ctx: Ctx, slug: string, userId: string): Promise<{ userId: string }> {
  const workspace = await getBySlugScoped(ctx, slug);
  assertCan(ctx, "member:remove", { workspaceId: workspace.id });
  const target = await withOwnerLock(workspace.id, async (tx) => {
    const found = await loadMembership(workspace.id, userId, tx);
    await assertNotLastOwner(workspace.id, userId, "member", tx);
    await recordDeparture(tx, workspace.id, found.userId, ctx.userId);
    await tx.delete(memberships).where(and(eq(memberships.workspaceId, workspace.id), eq(memberships.userId, found.userId)));
    // Saved AI chats can quote project data, so they do not outlive the membership.
    await tx.delete(aiChats).where(and(eq(aiChats.workspaceId, workspace.id), eq(aiChats.userId, found.userId)));
    await tx.delete(aiChatFolders).where(and(eq(aiChatFolders.workspaceId, workspace.id), eq(aiChatFolders.userId, found.userId)));
    return found;
  });
  // Removing another member has no "current" session to keep. A random id cannot
  // match a real session, so revokeAllExcept revokes every session for that user.
  await revokeAllExcept(target.userId, randomUUID());
  return { userId: target.userId };
}
