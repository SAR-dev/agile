import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { spaceMembers } from "@/db/schema/wiki";
import { notifyUser } from "@/lib/notifications/bus";
import { can, type SpaceAccess } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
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
 * Notifies people newly mentioned in an issue description, if they can view
 * the issue. The actor is never notified, and a failed lookup only skips that
 * one recipient.
 */
export async function notifyIssueMentions(input: {
  actorId: string;
  workspaceId: string;
  issueId: string;
  projectId: string;
  issueKey: string;
  issueTitle: string;
  oldContent: unknown;
  newContent: unknown;
}): Promise<void> {
  for (const userId of newlyMentionedUserIds(input.oldContent, input.newContent)) {
    if (userId === input.actorId) continue;
    const userCtx = await loadCtxForUser(userId).catch(() => null);
    if (!userCtx || !can(userCtx, "issue:view", { workspaceId: input.workspaceId, projectId: input.projectId })) continue;
    await notifyUser({
      userId,
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      type: "mentioned",
      issueId: input.issueId,
      payload: { key: input.issueKey, title: input.issueTitle },
    });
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
  for (const userId of newlyMentionedUserIds(input.oldContent, input.newContent)) {
    if (userId === input.actorId) continue;
    const userCtx = await loadCtxForUser(userId).catch(() => null);
    if (!userCtx) continue;
    const [member] = await db
      .select({ access: spaceMembers.access })
      .from(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, input.page.spaceId), eq(spaceMembers.userId, userId)))
      .limit(1);
    const access = await resolvePageAccess(userCtx, input.workspaceId, input.space, member?.access ?? null, input.page);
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
  }
  return notified;
}
