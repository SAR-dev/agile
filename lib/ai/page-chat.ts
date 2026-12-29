import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { spaces } from "@/db/schema/wiki";
import { findUserById } from "@/lib/auth/user";
import { type Ctx, can } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { getSettings } from "./settings-service";

/**
 * Ask AI on a wiki page: null when AI is off or not allowed. The chat belongs to
 * the space's project when the person may use AI there, and to no project otherwise.
 */
export async function pageChatConfig(ctx: Ctx, workspaceId: string, spaceId: string) {
  if (!can(ctx, "ai:use", { workspaceId })) return null;
  const settings = await getSettings(workspaceId);
  if (!settings.enabled) return null;
  const [linked] = await db
    .select({ id: projects.id, key: projects.key, chatName: projects.chatName })
    .from(spaces)
    .innerJoin(projects, eq(projects.id, spaces.projectId))
    .where(and(eq(spaces.id, spaceId), eq(spaces.workspaceId, workspaceId), eq(projects.workspaceId, workspaceId)));
  const project = linked && can(ctx, "ai:use", { workspaceId, projectId: linked.id }) ? linked : null;
  const user = await findUserById(ctx.userId);
  return {
    projectId: project?.id ?? null,
    projectKey: project?.key ?? null,
    assistantName: project?.chatName ?? null,
    pdfUploads: settings.allowPdfUploads,
    imageUploads: settings.supportsImages,
    user: user ? { id: ctx.userId, name: user.name, avatarUrl: avatarSrc(ctx.userId, user.avatarKey) } : undefined,
  };
}
