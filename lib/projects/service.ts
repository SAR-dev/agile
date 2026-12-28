import { and, count, eq, isNull, ne } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { labels, projectMemberChanges, projectMembers, projects, stars } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";
import { spaceMembers, spaces } from "@/db/schema/wiki";
import { memberships, statuses as ST } from "@/db/schema/workspaces";
import { isUniqueViolation } from "@/lib/db/unique";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { notifyUser } from "@/lib/notifications/bus";
import { assertCan, type Ctx, can, type ProjectRole } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import type { ProjectIconPreset } from "./icons";
import { applyPresetRows, notifyPresetChanges } from "./presets";
import { ROLE_PRESETS, type RolePreset } from "./role-presets";
import { applyProjectTemplate } from "./templates";

export type ProjectRow = typeof projects.$inferSelect;
export type LabelRow = typeof labels.$inferSelect;
export type ProjectSettingsInput = {
  name?: string;
  description?: string | null;
  leadId?: string | null;
  cycleEnabled?: boolean;
  cycleWeeks?: number;
  triageEnabled?: boolean;
  triageRequirePriority?: boolean;
  triageAssigneeIds?: string[];
};
export type LabelInput = { name: string; color: string };

const KEY_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;

function validKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

export async function listForWorkspace(ctx: Ctx, workspaceId: string) {
  assertCan(ctx, "project:view", { workspaceId });
  const rows = await db
    .select({
      id: projects.id,
      key: projects.key,
      name: projects.name,
      description: projects.description,
      iconKey: projects.iconKey,
      leadId: projects.leadId,
      cycleEnabled: projects.cycleEnabled,
      cycleWeeks: projects.cycleWeeks,
      triageEnabled: projects.triageEnabled,
      triageRequirePriority: projects.triageRequirePriority,
      triageAssigneeIds: projects.triageAssigneeIds,
      triageRotationIndex: projects.triageRotationIndex,
      chatName: projects.chatName,
      archivedAt: projects.archivedAt,
      createdAt: projects.createdAt,
    })
    .from(projects)
    .where(eq(projects.workspaceId, workspaceId))
    .orderBy(projects.key);
  // Restricted projects (Phase 11) are invisible to unlisted members.
  return rows.filter((project) => can(ctx, "project:view", { workspaceId, projectId: project.id }));
}

/**
 * Open (not done, not deleted) ticket count per project key in a workspace. A project
 * with no open tickets is absent from the map. "Open" matches the sprint list's rule.
 */
export async function openTicketCounts(ctx: Ctx, workspaceId: string): Promise<Map<string, number>> {
  assertCan(ctx, "project:view", { workspaceId });
  const rows = await db
    .select({ id: projects.id, key: projects.key, open: count(tickets.id) })
    .from(tickets)
    .innerJoin(projects, eq(projects.id, tickets.projectId))
    .innerJoin(ST, eq(ST.id, tickets.statusId))
    .where(and(eq(projects.workspaceId, workspaceId), isNull(tickets.deletedAt), ne(ST.category, "done")))
    .groupBy(projects.key, projects.id);
  return new Map(rows.filter((row) => can(ctx, "project:view", { workspaceId, projectId: row.id })).map((row) => [row.key, row.open]));
}

/** A project lead must be an active member of the project's own workspace. */
async function assertLead(workspaceId: string, leadId?: string | null): Promise<void> {
  if (!leadId) return;
  const [member] = await db
    .select({ id: memberships.userId })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, leadId), isNull(users.deactivatedAt)))
    .limit(1);
  if (!member) throw new ValidationError("Project lead must belong to this workspace", { leadId: "foreign" });
}

/**
 * Primary lead ⇒ lead role (E1): the member role stays authoritative for
 * permissions. A row never restricts the project (`projects.restricted` does).
 */
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type MemberRoleChange = {
  projectId: string;
  actorId: string;
  targetUserId: string;
  fromRole: ProjectRole | null;
  toRole: ProjectRole | null;
};

/** Append the E3 audit row inside the caller's transaction, so trail and change commit together. */
export async function recordMemberChange(tx: Tx, change: MemberRoleChange): Promise<void> {
  await tx.insert(projectMemberChanges).values({
    projectId: change.projectId,
    actorId: change.actorId,
    targetUserId: change.targetUserId,
    fromRole: change.fromRole,
    toRole: change.toRole,
  });
}

/**
 * Notify the affected user about their project role change (E3). Self-changes
 * are recorded in the audit trail but not notified — leads already see them
 * in project settings.
 */
export async function notifyMemberRoleChanged(input: {
  workspaceId: string;
  projectKey: string;
  actorId: string;
  targetUserId: string;
  fromRole: ProjectRole | null;
  toRole: ProjectRole | null;
}): Promise<void> {
  if (input.actorId === input.targetUserId) return;
  await notifyUser({
    userId: input.targetUserId,
    workspaceId: input.workspaceId,
    actorId: input.actorId,
    type: "role_changed",
    payload: {
      projectKey: input.projectKey,
      targetLabel: input.projectKey,
      fromRole: input.fromRole,
      toRole: input.toRole,
    },
  });
}

async function upsertLeadRole(tx: Tx, projectId: string, leadId: string): Promise<{ userId: string; fromRole: ProjectRole | null }> {
  const [existing] = await tx
    .select({ role: projectMembers.role })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, leadId)))
    .limit(1);
  await tx
    .insert(projectMembers)
    .values({ projectId, userId: leadId, role: "lead" })
    .onConflictDoUpdate({ target: [projectMembers.projectId, projectMembers.userId], set: { role: "lead" } });
  return { userId: leadId, fromRole: existing?.role ?? null };
}

export async function create(
  ctx: Ctx,
  workspaceId: string,
  input: {
    key: string;
    name: string;
    description?: string | null;
    leadId?: string | null;
    templateId?: string | null;
    rolePreset?: string | null;
    iconPreset?: ProjectIconPreset | null;
  },
) {
  assertCan(ctx, "project:create", { workspaceId });
  if (!validKey(input.key)) throw new ValidationError("Invalid project key", { key: "format" });
  await assertLead(workspaceId, input.leadId);
  const row = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(projects)
      .values({
        workspaceId,
        key: input.key,
        name: input.name,
        description: input.description ?? null,
        leadId: input.leadId ?? null,
        iconKey: input.iconPreset ? `preset:${input.iconPreset}` : null,
      })
      .onConflictDoNothing({ target: [projects.workspaceId, projects.key] })
      .returning();
    if (!created) throw new ValidationError("A project with this key already exists", { key: "taken" });
    if (input.leadId) await upsertLeadRole(tx, created.id, input.leadId);
    // Project templates (D5): clone the template's structure in the same tx,
    // so an unknown template_id leaves no half-created project behind.
    if (input.templateId) {
      await applyProjectTemplate(tx, workspaceId, created.id, input.templateId);
    }
    // Role presets (E4): "open" is the fresh-project default (no rows), so
    // only restricted presets apply rows here.
    if (input.rolePreset && input.rolePreset !== "open") {
      if (!(ROLE_PRESETS as readonly string[]).includes(input.rolePreset)) {
        throw new ValidationError("Unknown role preset", { rolePreset: "invalid" });
      }
      await applyPresetRows(tx, workspaceId, created, input.rolePreset as (typeof ROLE_PRESETS)[number], ctx.userId);
      created.restricted = true;
    }
    return created;
  });
  return row;
}

/** Resolve a project even when archived, for its settings/restore page only. */
export async function getScopedIncludingArchived(ctx: Ctx, workspaceId: string, key: string): Promise<ProjectRow> {
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.key, key)))
    .limit(1);
  if (!project) throw new NotFoundError("Project not found");
  if (project.archivedAt) {
    if (!can(ctx, "project:restore", { workspaceId, projectId: project.id })) throw new NotFoundError("Project not found");
  } else {
    assertCan(ctx, "project:view", { workspaceId, projectId: project.id });
  }
  return project;
}

/** Resolve a project by its workspace and key; never by key alone. Asserts project-scoped view access. */
export async function getScoped(ctx: Ctx, workspaceId: string, key: string): Promise<ProjectRow> {
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.key, key)))
    .limit(1);
  if (!project) throw new NotFoundError("Project not found");
  assertCan(ctx, "project:view", { workspaceId, projectId: project.id });
  return project;
}

export async function updateSettings(ctx: Ctx, workspaceId: string, key: string, input: ProjectSettingsInput) {
  const project = await getScoped(ctx, workspaceId, key);
  assertCan(ctx, "project:update", { workspaceId, projectId: project.id });
  await assertLead(workspaceId, input.leadId);
  for (const assigneeId of input.triageAssigneeIds ?? []) await assertLead(workspaceId, assigneeId);
  if (input.cycleWeeks !== undefined && (!Number.isInteger(input.cycleWeeks) || input.cycleWeeks < 1 || input.cycleWeeks > 12)) {
    throw new ValidationError("Cycle length must be between 1 and 12 weeks", { cycleWeeks: "invalid" });
  }
  const { row: updated, leadChange } = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(projects)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.leadId !== undefined ? { leadId: input.leadId } : {}),
        ...(input.cycleEnabled !== undefined ? { cycleEnabled: input.cycleEnabled } : {}),
        ...(input.cycleWeeks !== undefined ? { cycleWeeks: input.cycleWeeks } : {}),
        ...(input.triageEnabled !== undefined ? { triageEnabled: input.triageEnabled } : {}),
        ...(input.triageRequirePriority !== undefined ? { triageRequirePriority: input.triageRequirePriority } : {}),
        ...(input.triageAssigneeIds !== undefined ? { triageAssigneeIds: [...new Set(input.triageAssigneeIds)] } : {}),
        updatedAt: now(),
      })
      .where(and(eq(projects.id, project.id), eq(projects.workspaceId, workspaceId)))
      .returning();
    if (!row) throw new NotFoundError("Project not found");
    // Setting a primary lead grants the lead role in the same transaction (E1);
    // an actual role upgrade joins the audit trail (E3) in that transaction.
    let leadChange: { userId: string; fromRole: ProjectRole | null } | null = null;
    if (input.leadId) {
      leadChange = await upsertLeadRole(tx, project.id, input.leadId);
      if (leadChange && leadChange.fromRole !== "lead") {
        await recordMemberChange(tx, {
          projectId: project.id,
          actorId: ctx.userId,
          targetUserId: input.leadId,
          fromRole: leadChange.fromRole,
          toRole: "lead",
        });
      }
    }
    return { row, leadChange };
  });
  if (leadChange && leadChange.fromRole !== "lead") {
    await notifyMemberRoleChanged({
      workspaceId,
      projectKey: project.key,
      actorId: ctx.userId,
      targetUserId: leadChange.userId,
      fromRole: leadChange.fromRole,
      toRole: "lead",
    });
  }
  return updated;
}

/** Names the AI chat inside one project. An empty name puts the default back. */
export async function setChatName(ctx: Ctx, workspaceId: string, key: string, name: string): Promise<{ name: string | null }> {
  const project = await getScoped(ctx, workspaceId, key);
  assertCan(ctx, "project:update", { workspaceId, projectId: project.id });
  const chatName = name.trim() || null;
  await db
    .update(projects)
    .set({ chatName, updatedAt: now() })
    .where(and(eq(projects.id, project.id), eq(projects.workspaceId, workspaceId)));
  return { name: chatName };
}

export async function archive(ctx: Ctx, workspaceId: string, key: string) {
  const project = await getScoped(ctx, workspaceId, key);
  assertCan(ctx, "project:archive", { workspaceId, projectId: project.id });
  const [updated] = await db
    .update(projects)
    .set({ archivedAt: now(), updatedAt: now() })
    .where(and(eq(projects.id, project.id), eq(projects.workspaceId, workspaceId)))
    .returning();
  if (!updated) throw new NotFoundError("Project not found");
  return updated;
}

/** Restore an archived project. Only its lead (or workspace owner) may do so. */
export async function restore(ctx: Ctx, workspaceId: string, key: string) {
  const project = await getScopedIncludingArchived(ctx, workspaceId, key);
  assertCan(ctx, "project:restore", { workspaceId, projectId: project.id });
  const [updated] = await db
    .update(projects)
    .set({ archivedAt: null, updatedAt: now() })
    .where(and(eq(projects.id, project.id), eq(projects.workspaceId, workspaceId)))
    .returning();
  if (!updated) throw new NotFoundError("Project not found");
  return updated;
}

async function projectByKeyScoped(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  action: "label:manage" | "project:view" = "label:manage",
): Promise<ProjectRow> {
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.key, projectKey)))
    .limit(1);
  if (!project) throw new NotFoundError("Project not found");
  assertCan(ctx, action, { workspaceId, projectId: project.id });
  return project;
}

async function labelScoped(ctx: Ctx, workspaceId: string, projectKey: string, labelId: string): Promise<LabelRow> {
  const project = await projectByKeyScoped(ctx, workspaceId, projectKey);
  const [label] = await db
    .select()
    .from(labels)
    .where(and(eq(labels.id, labelId), eq(labels.projectId, project.id)))
    .limit(1);
  if (!label) throw new NotFoundError("Label not found");
  return label;
}

export async function listLabels(ctx: Ctx, workspaceId: string, projectKey: string) {
  const project = await projectByKeyScoped(ctx, workspaceId, projectKey, "project:view");
  return db.select().from(labels).where(eq(labels.projectId, project.id)).orderBy(labels.name);
}

export async function createLabel(ctx: Ctx, workspaceId: string, projectKey: string, input: LabelInput) {
  const project = await projectByKeyScoped(ctx, workspaceId, projectKey);
  const [row] = await db
    .insert(labels)
    .values({ projectId: project.id, name: input.name, color: input.color })
    .onConflictDoNothing({ target: [labels.projectId, labels.name] })
    .returning();
  if (!row) throw new ValidationError("A label with this name already exists", { name: "taken" });
  return row;
}

export async function renameLabel(ctx: Ctx, workspaceId: string, projectKey: string, labelId: string, name: string, color?: string) {
  const label = await labelScoped(ctx, workspaceId, projectKey, labelId);
  let updated: LabelRow | undefined;
  try {
    [updated] = await db
      .update(labels)
      .set({ name, ...(color !== undefined ? { color } : {}) })
      .where(and(eq(labels.id, label.id), eq(labels.projectId, label.projectId)))
      .returning();
  } catch (error) {
    if (isUniqueViolation(error)) throw new ValidationError("A label with this name already exists", { name: "taken" });
    throw error;
  }
  if (!updated) throw new NotFoundError("Label not found");
  return updated;
}

export async function deleteLabel(ctx: Ctx, workspaceId: string, projectKey: string, labelId: string) {
  const label = await labelScoped(ctx, workspaceId, projectKey, labelId);
  await db.delete(labels).where(and(eq(labels.id, label.id), eq(labels.projectId, label.projectId)));
  return { id: label.id };
}

export async function toggleStar(
  ctx: Ctx,
  workspaceId: string,
  targetType: "project" | "space",
  targetId: string,
): Promise<{ starred: boolean }> {
  assertCan(ctx, "project:view", { workspaceId });
  if (targetType === "project") {
    const [project] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, targetId), eq(projects.workspaceId, workspaceId)))
      .limit(1);
    if (!project) throw new NotFoundError("Project not found");
    assertCan(ctx, "project:view", { workspaceId, projectId: project.id });
  } else {
    const [space] = await db
      .select({ id: spaces.id, defaultAccess: spaces.defaultAccess, memberAccess: spaceMembers.access })
      .from(spaces)
      .leftJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)))
      .where(and(eq(spaces.id, targetId), eq(spaces.workspaceId, workspaceId)))
      .limit(1);
    if (!space) throw new NotFoundError("Space not found");
    assertCan(ctx, "page:view", {
      workspaceId,
      space: { defaultAccess: space.defaultAccess, memberAccess: space.memberAccess },
    });
  }

  return db.transaction(async (tx) => {
    const scope = and(eq(stars.userId, ctx.userId), eq(stars.targetType, targetType), eq(stars.targetId, targetId));
    const [inserted] = await tx
      .insert(stars)
      .values({ userId: ctx.userId, targetType, targetId, createdAt: now() })
      .onConflictDoNothing({ target: [stars.userId, stars.targetType, stars.targetId] })
      .returning({ targetId: stars.targetId });
    if (inserted) return { starred: true };
    await tx.delete(stars).where(scope);
    return { starred: false };
  });
}

/** Ids of the caller's starred projects in this workspace (home page, sidebar). */
/** Raw starred project/space rows for the sidebar nav (caller filters by access). */
export async function starredNavRows(userId: string, workspaceId: string) {
  const [starredProjects, starredSpaces] = await Promise.all([
    db
      .select({ id: projects.id, key: projects.key, name: projects.name, iconKey: projects.iconKey })
      .from(stars)
      .innerJoin(projects, eq(stars.targetId, projects.id))
      .where(
        and(eq(stars.userId, userId), eq(stars.targetType, "project"), eq(projects.workspaceId, workspaceId), isNull(projects.archivedAt)),
      )
      .orderBy(projects.name),
    db
      .select({ id: spaces.id, key: spaces.key, name: spaces.name })
      .from(stars)
      .innerJoin(spaces, eq(stars.targetId, spaces.id))
      .where(and(eq(stars.userId, userId), eq(stars.targetType, "space"), eq(spaces.workspaceId, workspaceId), isNull(spaces.archivedAt)))
      .orderBy(spaces.name),
  ]);
  return { projects: starredProjects, spaces: starredSpaces };
}

export async function starredProjectIds(ctx: Ctx, workspaceId: string): Promise<string[]> {
  const rows = await db
    .select({ id: projects.id })
    .from(projects)
    .innerJoin(stars, and(eq(stars.targetId, projects.id), eq(stars.targetType, "project")))
    .where(and(eq(projects.workspaceId, workspaceId), eq(stars.userId, ctx.userId), isNull(projects.archivedAt)));
  return rows.map((row) => row.id);
}

/** Applies a preset to an existing project (leads/owners, via project:members). */
export async function applyRolePreset(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  preset: RolePreset,
): Promise<{ preset: RolePreset; changedCount: number }> {
  if (!(ROLE_PRESETS as readonly string[]).includes(preset)) {
    throw new ValidationError("Unknown role preset", { preset: "invalid" });
  }
  const project = await getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:members", { workspaceId, projectId: project.id });
  const { changed } = await db.transaction(async (tx) => applyPresetRows(tx, workspaceId, project, preset, ctx.userId));
  await notifyPresetChanges(workspaceId, project.key, ctx.userId, changed);
  return { preset, changedCount: changed.length };
}
