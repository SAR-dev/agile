import { randomUUID } from "node:crypto";
import { and, count, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { announcements } from "@/db/schema/announcements";
import { apiTokens } from "@/db/schema/api";
import { attachments } from "@/db/schema/attachments";
import { recoveryCodes, sessions, userSettings, users } from "@/db/schema/identity";
import { projects } from "@/db/schema/projects";
import { instanceSettings } from "@/db/schema/settings";
import { tickets } from "@/db/schema/tickets";
import { invites, memberships, workspaces } from "@/db/schema/workspaces";
import {
  invalidateVirusScanCache,
  getVirusScanSettings as readVirusScanSettings,
  VIRUS_SCAN_KEY,
  type VirusScanSettings,
  virusScanSettingsSchema,
} from "@/lib/attachments/virus-scan";
import { newToken, sha256Hex } from "@/lib/auth/crypto";
import { revokeAllExcept } from "@/lib/auth/session";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import {
  contextImagePolicySchema,
  IMAGE_PROCESSING_KEY,
  type ImageProcessingSettings,
  imageProcessingSettingsSchema,
  invalidateImagePolicyCache,
  getImageSettings as readImageSettings,
  resolveContextPolicy,
} from "@/lib/images/policy";
import { processImage } from "@/lib/images/process";
import { type Ctx, isSystemAdmin } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { normalizeReactionEmojis } from "@/lib/projects/reaction-emojis";
import { setProjectReactionEmojis } from "@/lib/projects/reaction-emojis-service";
import { now } from "@/lib/time";
import {
  invalidateVideoPolicyCache,
  getVideoSettings as readVideoSettings,
  VIDEO_PROCESSING_KEY,
  type VideoProcessingSettings,
  videoProcessingSettingsSchema,
} from "@/lib/videos/policy";
import { INVITE_TTL_DAYS } from "@/lib/workspaces/constants";
import { logAdminAction } from "./audit";
import { setOwnerSchema } from "./schemas";

function requireAdmin(ctx: Ctx): void {
  if (!isSystemAdmin(ctx)) throw new ForbiddenError("System admin required");
}

async function workspaceBySlug(slug: string) {
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.slug, slug)).limit(1);
  if (!workspace) throw new NotFoundError("Workspace not found");
  return workspace;
}

export async function setUserActive(ctx: Ctx, userId: string, active: boolean) {
  requireAdmin(ctx);
  // One transaction: the account is never deactivated with live sessions or tokens,
  // and self-deactivation / losing the last system admin are refused server-side.
  const user = await db.transaction(async (tx) => {
    const [target] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!target) throw new NotFoundError("User not found");
    if (!active) {
      if (userId === ctx.userId) throw new ValidationError("You can't deactivate your own account");
      if (target.systemRole === "admin" && !target.deactivatedAt) {
        // Lock active admin rows in a stable order so concurrent deactivations
        // cannot both pass the last-admin check.
        const activeAdmins = await tx
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.systemRole, "admin"), isNull(users.deactivatedAt)))
          .orderBy(users.id)
          .for("update");
        if (activeAdmins.length <= 1) throw new ValidationError("The last system admin cannot be deactivated");
      }
    }
    await tx
      .update(users)
      .set({ deactivatedAt: active ? null : now(), updatedAt: now() })
      .where(eq(users.id, userId));
    if (active) return target;
    await tx
      .update(sessions)
      .set({ revokedAt: now() })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
    // API tokens die with the account too (getApiCtx also rejects deactivated creators).
    await tx
      .update(apiTokens)
      .set({ revokedAt: now() })
      .where(and(eq(apiTokens.createdBy, userId), isNull(apiTokens.revokedAt)));
    return target;
  });
  await logAdminAction(ctx, active ? "user:reactivate" : "user:deactivate", "user", userId, { email: user.email });
  return { userId, active };
}

/**
 * Sets or clears a user's title (`job_title`). The title is instance-wide (shown in the
 * team view), so only a system admin changes it, and the change is audited.
 */
export async function setUserTitle(ctx: Ctx, userId: string, title: string | null) {
  requireAdmin(ctx);
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new NotFoundError("User not found");
  const value = title?.trim().slice(0, 80) || null;
  // Saving the dialog unchanged is not a change: nothing to write or audit.
  if (value === user.jobTitle) return { userId, jobTitle: value };
  await db.update(users).set({ jobTitle: value, updatedAt: now() }).where(eq(users.id, userId));
  // The previous title stays in the audit row, so a mistaken overwrite can be undone.
  await logAdminAction(ctx, value ? "user:setTitle" : "user:clearTitle", "user", userId, {
    email: user.email,
    title: value ?? "",
    previousTitle: user.jobTitle ?? "",
  });
  return { userId, jobTitle: value };
}

export async function revokeUserSessions(ctx: Ctx, userId: string) {
  requireAdmin(ctx);
  const result = await db
    .update(sessions)
    .set({ revokedAt: now() })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  await logAdminAction(ctx, "user:sessions-revoke", "user", userId, { count: result.length });
  return { userId, count: result.length };
}

export async function resetUserTotp(ctx: Ctx, userId: string) {
  requireAdmin(ctx);
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new NotFoundError("User not found");
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ totpEnabled: false, totpSecretEnc: null, totpLastUsedStep: null, updatedAt: now() })
      .where(eq(users.id, userId));
    await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
  });
  // A reset must evict the possibly-compromised account everywhere:
  // every session and every API token dies with the old second factor.
  await revokeAllExcept(userId, randomUUID());
  await db
    .update(apiTokens)
    .set({ revokedAt: now() })
    .where(and(eq(apiTokens.createdBy, userId), isNull(apiTokens.revokedAt)));
  await logAdminAction(ctx, "user:totp-reset", "user", userId, { email: user.email });
  return { userId };
}

export async function setWorkspaceArchived(ctx: Ctx, slug: string, archived: boolean) {
  requireAdmin(ctx);
  const workspace = await workspaceBySlug(slug);
  await db
    .update(workspaces)
    .set({ archivedAt: archived ? now() : null, updatedAt: now() })
    .where(eq(workspaces.id, workspace.id));
  await logAdminAction(ctx, archived ? "workspace:archive" : "workspace:restore", "workspace", workspace.id, { slug });
  return { id: workspace.id, slug, archived };
}

export async function setWorkspaceQuota(ctx: Ctx, slug: string, quotaBytes: number | null) {
  requireAdmin(ctx);
  const workspace = await workspaceBySlug(slug);
  await db.update(workspaces).set({ attachmentQuotaBytes: quotaBytes, updatedAt: now() }).where(eq(workspaces.id, workspace.id));
  await logAdminAction(ctx, "workspace:quota", "workspace", workspace.id, { slug, quotaBytes });
  return { id: workspace.id, slug, quotaBytes };
}

export async function createAnnouncement(
  ctx: Ctx,
  input: { message: string; kind: "info" | "warning" | "maintenance"; startsAt?: string | null; endsAt?: string | null },
) {
  requireAdmin(ctx);
  const [row] = await db
    .insert(announcements)
    .values({
      message: input.message,
      kind: input.kind,
      startsAt: input.startsAt ? new Date(input.startsAt) : undefined,
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
      createdBy: ctx.userId,
    })
    .returning();
  await logAdminAction(ctx, "announcement:create", "announcement", row?.id, { kind: input.kind });
  return row;
}

export async function setAnnouncementActive(ctx: Ctx, id: string, active: boolean) {
  requireAdmin(ctx);
  const [row] = await db.update(announcements).set({ active }).where(eq(announcements.id, id)).returning();
  if (!row) throw new NotFoundError("Announcement not found");
  await logAdminAction(ctx, active ? "announcement:activate" : "announcement:deactivate", "announcement", id, {});
  return { id, active };
}

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

async function uniqueWorkspaceSlug(name: string, executor: Executor = db): Promise<string> {
  const base =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "workspace";
  for (let suffix = 1; ; suffix += 1) {
    const slug = suffix === 1 ? base : `${base}-${suffix}`;
    const [existing] = await executor.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.slug, slug)).limit(1);
    if (!existing) return slug;
  }
}

/**
 * Creates a workspace with its first owner, mirroring `cli.js create-workspace`:
 * the owner user is found or created, made owner-member, and issued a 7-day
 * setup invite. The raw setup token is returned once, in this process only, so
 * the caller can email it; only its hash is stored. It must never reach a
 * client response — accepting a setup link proves nothing about email
 * ownership, so showing it would let a system admin take over the owner
 * account (see docs/decisions.md, "System admins never hold memberships").
 */
export async function createWorkspace(
  ctx: Ctx,
  input: { name: string; ownerEmail: string; ownerName: string },
): Promise<{ id: string; slug: string; name: string; ownerEmail: string; setupToken: string; locale: string | null }> {
  requireAdmin(ctx);
  const name = input.name.trim();
  const ownerName = input.ownerName.trim();
  const email = input.ownerEmail.trim().toLowerCase();
  const setupToken = newToken();
  const [existing] = await db
    .select({ id: users.id, deactivatedAt: users.deactivatedAt, systemRole: users.systemRole, locale: userSettings.locale })
    .from(users)
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(eq(users.email, email))
    .limit(1);
  // A system admin holds no memberships, so making one the owner would leave
  // the workspace ownerless (docs/decisions.md, "System admins never hold
  // memberships").
  if (existing?.systemRole === "admin") {
    throw new ForbiddenError("A system admin can't be a workspace owner. Use a different email.");
  }
  if (existing?.deactivatedAt) throw new ValidationError("Owner account is deactivated", { ownerEmail: "deactivated" });

  const created = await db.transaction(async (tx) => {
    let userId = existing?.id;
    if (!userId) {
      const [createdUser] = await tx.insert(users).values({ email, name: ownerName }).returning({ id: users.id });
      userId = createdUser?.id;
    }
    if (!userId) throw new ValidationError("Owner could not be created", { ownerEmail: "invalid" });

    const slug = await uniqueWorkspaceSlug(name, tx);
    const [workspace] = await tx
      .insert(workspaces)
      .values({ slug, name, createdBy: userId })
      .returning({ id: workspaces.id, slug: workspaces.slug, name: workspaces.name });
    if (!workspace) throw new ValidationError("Workspace could not be created", { name: "invalid" });

    await tx.insert(memberships).values({ workspaceId: workspace.id, userId, role: "owner" });
    await tx.insert(invites).values({
      workspaceId: workspace.id,
      email,
      role: "owner",
      tokenHash: sha256Hex(setupToken),
      invitedBy: ctx.userId,
      expiresAt: new Date(now().getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000),
      locale: existing?.locale ?? null,
      setup: true,
    });
    return { workspace, userId };
  });

  await logAdminAction(ctx, "workspace:create", "workspace", created.workspace.id, { slug: created.workspace.slug, email });
  return { ...created.workspace, ownerEmail: email, setupToken, locale: existing?.locale ?? null };
}

/**
 * Rotates the pending owner setup invite so a failed or lost setup email can
 * be sent again: a fresh raw token (the stored hash cannot be reversed) with
 * a fresh 7-day expiry, invalidating the previous link.
 */
export async function resendWorkspaceSetup(
  ctx: Ctx,
  slug: string,
): Promise<{ id: string; name: string; ownerEmail: string; setupToken: string; locale: string | null }> {
  requireAdmin(ctx);
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.slug, slug)).limit(1);
  if (!workspace) throw new NotFoundError("Workspace not found");
  // The setup invite is the one addressed to someone who is already an owner;
  // invites that owners send themselves go to people who are not members yet.
  const [found] = await db
    .select({ invite: invites })
    .from(invites)
    .innerJoin(users, eq(users.email, invites.email))
    .innerJoin(memberships, and(eq(memberships.userId, users.id), eq(memberships.workspaceId, invites.workspaceId)))
    .where(and(eq(invites.workspaceId, workspace.id), eq(memberships.role, "owner"), isPendingOwnerInvite()))
    .orderBy(desc(invites.createdAt))
    .limit(1);
  const pending = found?.invite;
  if (!pending) throw new ValidationError("This workspace has no pending setup invite", { slug: "no-invite" });

  const setupToken = newToken();
  await db
    .update(invites)
    .set({
      tokenHash: sha256Hex(setupToken),
      expiresAt: new Date(now().getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000),
    })
    .where(eq(invites.id, pending.id));
  await logAdminAction(ctx, "workspace:setup-resend", "workspace", workspace.id, { slug });
  return { id: workspace.id, name: workspace.name, ownerEmail: pending.email, setupToken, locale: pending.locale };
}

const isPendingOwnerInvite = () =>
  and(eq(invites.setup, true), eq(invites.role, "owner"), isNull(invites.acceptedAt), isNull(invites.revokedAt));

/**
 * Appoint an active non-admin as a workspace owner from the system plane.
 * Mirrors `cli.js set-owner` for `/admin/workspaces`, recording the human
 * actor in admin_audit so a workspace with no usable owner can be repaired.
 */
export async function setWorkspaceOwner(
  ctx: Ctx,
  input: { slug: string; email: string; name?: string },
): Promise<{ email: string; slug: string; created: boolean }> {
  requireAdmin(ctx);
  const { slug, name } = setOwnerSchema.parse(input);
  const email = input.email.trim().toLowerCase();

  const result = await db.transaction(async (tx) => {
    const [workspace] = await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.slug, slug)).limit(1);
    if (!workspace) throw new NotFoundError("Workspace not found");

    const [existing] = await tx
      .select({ id: users.id, systemRole: users.systemRole, deactivatedAt: users.deactivatedAt })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing?.systemRole === "admin") {
      throw new ValidationError("A system admin can't be a workspace owner. Use a different email.", { email: "systemAdmin" });
    }
    if (existing?.deactivatedAt) throw new ValidationError("The account is deactivated", { email: "deactivated" });

    let userId = existing?.id;
    let created = false;
    if (!userId) {
      if (!name) throw new ValidationError("No user with that email; enter a name to create the account", { name: "required" });
      const [createdUser] = await tx.insert(users).values({ email, name }).returning({ id: users.id });
      userId = createdUser?.id;
      created = true;
    }
    if (!userId) throw new ValidationError("Owner could not be created", { ownerEmail: "invalid" });

    await tx
      .insert(memberships)
      .values({ workspaceId: workspace.id, userId, role: "owner" })
      .onConflictDoUpdate({ target: [memberships.workspaceId, memberships.userId], set: { role: "owner" } });
    return { workspaceId: workspace.id, email, slug, created };
  });

  await logAdminAction(ctx, "workspace:set-owner", "workspace", result.workspaceId, { email, slug, source: "ui" });
  return { email: result.email, slug: result.slug, created: result.created };
}

/** Overview counters + recent audit rows for the admin home page. */
export async function getAdminOverview(ctx: Ctx) {
  requireAdmin(ctx);
  const [[userTotals], [adminTotals], [deactivatedTotals], [workspaceTotals], [archivedTotals], audit] = await Promise.all([
    db.select({ n: count() }).from(users),
    db.select({ n: count() }).from(users).where(eq(users.systemRole, "admin")),
    db.select({ n: count() }).from(users).where(isNotNull(users.deactivatedAt)),
    db.select({ n: count() }).from(workspaces),
    db.select({ n: count() }).from(workspaces).where(isNotNull(workspaces.archivedAt)),
    db
      .select({
        id: adminAudit.id,
        action: adminAudit.action,
        targetType: adminAudit.targetType,
        detail: adminAudit.detail,
        createdAt: adminAudit.createdAt,
        actorName: users.name,
      })
      .from(adminAudit)
      .leftJoin(users, eq(adminAudit.actorId, users.id))
      .orderBy(desc(adminAudit.createdAt))
      .limit(20),
  ]);
  return {
    userTotal: userTotals?.n ?? 0,
    adminTotal: adminTotals?.n ?? 0,
    deactivatedTotal: deactivatedTotals?.n ?? 0,
    workspaceTotal: workspaceTotals?.n ?? 0,
    archivedTotal: archivedTotals?.n ?? 0,
    audit,
  };
}

/** All users plus per-user workspace counts, for the admin users page. */
export async function listAdminUsers(ctx: Ctx) {
  requireAdmin(ctx);
  const [rows, membershipCounts] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        avatarKey: users.avatarKey,
        systemRole: users.systemRole,
        deactivatedAt: users.deactivatedAt,
        totpEnabled: users.totpEnabled,
        jobTitle: users.jobTitle,
      })
      .from(users)
      .orderBy(users.name),
    db.select({ userId: memberships.userId, n: count() }).from(memberships).groupBy(memberships.userId),
  ]);
  return {
    users: rows.map(({ avatarKey, ...row }) => ({ ...row, avatarUrl: avatarSrc(row.id, avatarKey) })),
    workspaceCounts: new Map(membershipCounts.map((item) => [item.userId, item.n])),
  };
}

/** Latest announcements for the admin announcements page. */
export async function listAdminAnnouncements(ctx: Ctx) {
  requireAdmin(ctx);
  return db.select().from(announcements).orderBy(desc(announcements.createdAt)).limit(50);
}

export type AdminWorkspaceOwner = { name: string; email: string; status: "active" | "deactivated" | "systemAdmin" };

/** All workspaces plus per-workspace owner names, member/project/ticket counts and storage bytes. */
export async function listAdminWorkspaces(ctx: Ctx) {
  requireAdmin(ctx);
  const [rows, owners, setupRows, memberCounts, projectCounts, ticketCounts, storage] = await Promise.all([
    db.select().from(workspaces).orderBy(workspaces.name),
    db
      .select({
        workspaceId: memberships.workspaceId,
        name: users.name,
        email: users.email,
        deactivatedAt: users.deactivatedAt,
        systemRole: users.systemRole,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.role, "owner"))
      .orderBy(users.name),
    db
      .select({ workspaceId: invites.workspaceId })
      .from(invites)
      .innerJoin(users, eq(users.email, invites.email))
      .innerJoin(memberships, and(eq(memberships.userId, users.id), eq(memberships.workspaceId, invites.workspaceId)))
      .where(and(eq(memberships.role, "owner"), isPendingOwnerInvite())),
    db.select({ id: memberships.workspaceId, n: count() }).from(memberships).groupBy(memberships.workspaceId),
    db.select({ id: projects.workspaceId, n: count() }).from(projects).groupBy(projects.workspaceId),
    db
      .select({ id: projects.workspaceId, n: count() })
      .from(tickets)
      .innerJoin(projects, eq(tickets.projectId, projects.id))
      .where(isNull(tickets.deletedAt))
      .groupBy(projects.workspaceId),
    db
      .select({ id: attachments.workspaceId, n: sql<number>`coalesce(sum(${attachments.sizeBytes}), 0)` })
      .from(attachments)
      .where(and(eq(attachments.status, "ready"), isNull(attachments.deletedAt)))
      .groupBy(attachments.workspaceId),
  ]);
  const toMap = (rowsIn: { id: string; n: number }[]) => new Map(rowsIn.map((item) => [item.id, item.n]));
  const ownersByWorkspace = new Map<string, AdminWorkspaceOwner[]>();
  for (const owner of owners) {
    const list = ownersByWorkspace.get(owner.workspaceId) ?? [];
    const status = owner.systemRole === "admin" ? "systemAdmin" : owner.deactivatedAt ? "deactivated" : "active";
    list.push({ name: owner.name, email: owner.email, status });
    // Owners who can actually run the workspace come first.
    list.sort((a, b) => Number(b.status === "active") - Number(a.status === "active"));
    ownersByWorkspace.set(owner.workspaceId, list);
  }
  return {
    workspaces: rows,
    owners: ownersByWorkspace,
    setupPending: new Set(setupRows.map((row) => row.workspaceId)),
    memberCounts: toMap(memberCounts),
    projectCounts: toMap(projectCounts),
    ticketCounts: toMap(ticketCounts),
    storageBytes: toMap(storage),
  };
}

/** Stored per-context image processing policies (defaults when never set). */
export async function getImageSettings(ctx: Ctx): Promise<ImageProcessingSettings> {
  requireAdmin(ctx);
  return readImageSettings();
}

/** Validate and persist image processing policies; cached copies refresh immediately. */
/** Stored virus-scan policy (defaults when never set). */
export async function getVirusScanSettings(ctx: Ctx): Promise<VirusScanSettings> {
  requireAdmin(ctx);
  return readVirusScanSettings();
}

/** Validate and persist virus-scan policy; cached copies refresh immediately. */
export async function setVirusScanSettings(ctx: Ctx, input: VirusScanSettings): Promise<VirusScanSettings> {
  requireAdmin(ctx);
  const settings = virusScanSettingsSchema.parse(input);
  await db
    .insert(instanceSettings)
    .values({ key: VIRUS_SCAN_KEY, value: settings, updatedBy: ctx.userId })
    .onConflictDoUpdate({
      target: instanceSettings.key,
      set: { value: settings, updatedBy: ctx.userId, updatedAt: now() },
    });
  invalidateVirusScanCache();
  await logAdminAction(ctx, "settings:virus-scan", "instance_settings", null, {
    enabled: settings.enabled,
    failClosed: settings.failClosed,
    timeoutMs: settings.timeoutMs,
  });
  return settings;
}

/** Stored per-context video processing policies (defaults when never set). */
export async function getVideoSettings(ctx: Ctx): Promise<VideoProcessingSettings> {
  requireAdmin(ctx);
  return readVideoSettings();
}

/** Validate and persist video processing policies; cached copies refresh immediately. */
export async function setVideoSettings(ctx: Ctx, input: VideoProcessingSettings): Promise<VideoProcessingSettings> {
  requireAdmin(ctx);
  const settings = videoProcessingSettingsSchema.parse(input);
  await db
    .insert(instanceSettings)
    .values({ key: VIDEO_PROCESSING_KEY, value: settings, updatedBy: ctx.userId })
    .onConflictDoUpdate({
      target: instanceSettings.key,
      set: { value: settings, updatedBy: ctx.userId, updatedAt: now() },
    });
  invalidateVideoPolicyCache();
  await logAdminAction(ctx, "settings:video-processing", "instance_settings", null, {
    contexts: Object.entries(settings.contexts).map(([context, policy]) => ({ context, runAt: policy.runAt })),
  });
  return settings;
}

export async function setImageSettings(ctx: Ctx, input: ImageProcessingSettings): Promise<ImageProcessingSettings> {
  requireAdmin(ctx);
  const settings = imageProcessingSettingsSchema.parse(input);
  await db
    .insert(instanceSettings)
    .values({ key: IMAGE_PROCESSING_KEY, value: settings, updatedBy: ctx.userId })
    .onConflictDoUpdate({
      target: instanceSettings.key,
      set: { value: settings, updatedBy: ctx.userId, updatedAt: now() },
    });
  invalidateImagePolicyCache();
  await logAdminAction(ctx, "settings:image-processing", "instance_settings", null, {
    contexts: Object.entries(settings.contexts).map(([context, policy]) => ({
      context,
      runAt: policy.runAt,
      preset: policy.preset,
    })),
  });
  return settings;
}

export type ImageProcessingTestResult = {
  originalSizeBytes: number;
  processedSizeBytes: number | null;
  mimeType: string | null;
  /** Data URL preview of the processed bytes; null when omitted (too large) or unchanged. */
  previewDataUrl: string | null;
};

const MAX_TEST_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_TEST_PREVIEW_BYTES = 1_500_000;

/**
 * Workspaces plus the projects of one of them, with their effective comment
 * reaction emojis. Read from the system plane (`/admin/settings/reactions`),
 * so it never goes through a membership: `slug` picks the workspace to edit
 * (an unknown slug falls back to the first workspace, and with no workspaces
 * at all `selected` is null).
 */
export async function listReactionTargets(ctx: Ctx, slug?: string) {
  requireAdmin(ctx);
  const rows = await db
    .select({ id: workspaces.id, slug: workspaces.slug, name: workspaces.name })
    .from(workspaces)
    .orderBy(workspaces.name);
  const selected = rows.find((row) => row.slug === slug) ?? rows[0] ?? null;
  const projectRows = selected
    ? await db
        .select({
          key: projects.key,
          name: projects.name,
          reactionEmojis: projects.reactionEmojis,
          archivedAt: projects.archivedAt,
        })
        .from(projects)
        .where(eq(projects.workspaceId, selected.id))
        .orderBy(projects.key)
    : [];
  return {
    workspaces: rows,
    selected,
    projects: projectRows.map((row) => ({
      key: row.key,
      name: row.name,
      archived: Boolean(row.archivedAt),
      emojis: normalizeReactionEmojis(row.reactionEmojis),
    })),
  };
}

/** Change one project's reaction emojis from the system plane, with an audit entry. */
export async function setReactionEmojis(ctx: Ctx, workspaceId: string, key: string, emojis: unknown): Promise<string[]> {
  requireAdmin(ctx);
  const saved = await setProjectReactionEmojis(ctx, workspaceId, key, emojis);
  await logAdminAction(ctx, "settings:reaction-emojis", "project", null, { workspaceId, key, emojis: saved });
  return saved;
}

/**
 * Runs one context policy against sample bytes for the admin test panel.
 * Stores nothing; the processed result is returned for size/preview only.
 */
export async function testImageProcessing(
  ctx: Ctx,
  input: { contextPolicy: ImageProcessingSettings["contexts"][keyof ImageProcessingSettings["contexts"]]; mimeType: string; bytes: Buffer },
): Promise<ImageProcessingTestResult> {
  requireAdmin(ctx);
  if (input.bytes.length === 0 || input.bytes.length > MAX_TEST_IMAGE_BYTES) {
    throw new ValidationError("Test images must be between 1 byte and 10 MB");
  }
  const policy = resolveContextPolicy(contextImagePolicySchema.parse(input.contextPolicy));
  const processed = await processImage(input.bytes, input.mimeType, policy);
  if (!processed) {
    return { originalSizeBytes: input.bytes.length, processedSizeBytes: null, mimeType: null, previewDataUrl: null };
  }
  return {
    originalSizeBytes: input.bytes.length,
    processedSizeBytes: processed.bytes.length,
    mimeType: processed.mimeType,
    previewDataUrl:
      processed.bytes.length <= MAX_TEST_PREVIEW_BYTES ? `data:${processed.mimeType};base64,${processed.bytes.toString("base64")}` : null,
  };
}
