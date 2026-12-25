import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index";
import { pagePermissions, spaceMembers } from "@/db/schema/wiki";
import { logger } from "@/lib/logger";
import { notifyUser } from "@/lib/notifications/bus";
import { can, type SpaceAccess } from "@/lib/permissions/can";
import { loadCtxForUsers } from "@/lib/permissions/ctx";
import { resolvePageAccess } from "@/lib/wiki/shared";

/**
 * @mentions in stored editor documents. Only the referenced user ids are
 * read; the display name lives in the document but grants nothing.
 */
export function mentionedUserIds(content: unknown): string[] {
  const ids = new Set<string>();
  const walk = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    const node = value as { type?: unknown; attrs?: { userId?: unknown }; content?: unknown };
    if (node.type === "mention" && typeof node.attrs?.userId === "string") ids.add(node.attrs.userId);
    if (Array.isArray(node.content)) for (const child of node.content) walk(child);
  };
  walk(content);
  return [...ids];
}

/** Users named in the new document but not in the previous one. */
export function newlyMentionedUserIds(oldContent: unknown, newContent: unknown): string[] {
  const before = new Set(mentionedUserIds(oldContent));
  return mentionedUserIds(newContent).filter((id) => !before.has(id));
}

/**
 * Notifies people newly mentioned in an ticket description, if they can view
 * the ticket. The actor is never notified, and a failed lookup only skips that
 * one recipient.
 */
export async function notifyTicketMentions(input: {
  actorId: string;
  workspaceId: string;
  ticketId: string;
  projectId: string;
  ticketKey: string;
  ticketTitle: string;
  oldContent: unknown;
  newContent: unknown;
}): Promise<void> {
  const targets = newlyMentionedUserIds(input.oldContent, input.newContent).filter((id) => id !== input.actorId);
  if (targets.length === 0) return;
  // Batch the context loads; this runs after the save committed, so a failed
  // lookup must not undo it.
  let ctxs: Awaited<ReturnType<typeof loadCtxForUsers>>;
  try {
    ctxs = await loadCtxForUsers(targets);
  } catch (error) {
    logger.warn({ err: error, ticketId: input.ticketId }, "mention context lookup failed");
    return;
  }
  for (const userId of targets) {
    // Best-effort: one failed recipient must not skip the rest.
    try {
      const userCtx = ctxs.get(userId);
      if (!userCtx || !can(userCtx, "ticket:view", { workspaceId: input.workspaceId, projectId: input.projectId })) continue;
      await notifyUser({
        userId,
        workspaceId: input.workspaceId,
        actorId: input.actorId,
        type: "mentioned",
        ticketId: input.ticketId,
        payload: { key: input.ticketKey, title: input.ticketTitle },
      });
    } catch (error) {
      logger.warn({ err: error, userId, ticketId: input.ticketId }, "mention notification failed");
    }
  }
}

/**
 * Notifies people newly mentioned in a wiki page version, if they can view
 * the page (space access refined by any page restriction). Returns who was
 * notified, so the watcher fan-out can skip them.
 */
export async function notifyPageMentions(input: {
  actorId: string;
  workspaceId: string;
  page: { id: string; title: string; spaceId: string; inheritSpaceAccess: boolean };
  space: { defaultAccess: SpaceAccess };
  oldContent: unknown;
  newContent: unknown;
}): Promise<string[]> {
  const notified: string[] = [];
  const targets = newlyMentionedUserIds(input.oldContent, input.newContent).filter((id) => id !== input.actorId);
  if (targets.length === 0) return notified;
  // Two batched loads instead of two queries per mentioned user.
  let ctxs: Awaited<ReturnType<typeof loadCtxForUsers>>;
  let memberAccess: Map<string, SpaceAccess>;
  let pageGrantAccess: Map<string, SpaceAccess>;
  try {
    [ctxs, memberAccess, pageGrantAccess] = await Promise.all([
      loadCtxForUsers(targets),
      db
        .select({ userId: spaceMembers.userId, access: spaceMembers.access })
        .from(spaceMembers)
        .where(and(eq(spaceMembers.spaceId, input.page.spaceId), inArray(spaceMembers.userId, targets)))
        .then((rows) => new Map(rows.map((row) => [row.userId, row.access]))),
      input.page.inheritSpaceAccess
        ? Promise.resolve(new Map<string, SpaceAccess>())
        : db
            .select({ userId: pagePermissions.userId, access: pagePermissions.access })
            .from(pagePermissions)
            .where(and(eq(pagePermissions.pageId, input.page.id), inArray(pagePermissions.userId, targets)))
            .then((rows) => new Map(rows.map((row) => [row.userId, row.access]))),
    ]);
  } catch (error) {
    logger.warn({ err: error, pageId: input.page.id }, "mention context lookup failed");
    return notified;
  }
  for (const userId of targets) {
    // Best-effort: this runs after the publish committed, so one failure must not undo it.
    try {
      const userCtx = ctxs.get(userId);
      if (!userCtx) continue;
      const access = await resolvePageAccess(
        userCtx,
        input.workspaceId,
        input.space,
        memberAccess.get(userId) ?? null,
        input.page,
        pageGrantAccess.get(userId) ?? null,
      );
      if (!can(userCtx, "page:view", { workspaceId: input.workspaceId, pageAccess: access })) continue;
      await notifyUser({
        userId,
        workspaceId: input.workspaceId,
        actorId: input.actorId,
        type: "mentioned",
        pageId: input.page.id,
        payload: { pageTitle: input.page.title },
      });
      notified.push(userId);
    } catch (error) {
      logger.warn({ err: error, userId, pageId: input.page.id }, "mention notification failed");
    }
  }
  return notified;
}
