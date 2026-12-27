import "server-only";
import { type Ctx, can } from "@/lib/permissions/can";
import { listForWorkspace } from "@/lib/projects/service";

/** The projects whose chats the person may use. Restricted projects they cannot see are not among them. */
export async function chatProjects(ctx: Ctx, workspaceId: string) {
  const projects = await listForWorkspace(ctx, workspaceId);
  return projects
    .filter((project) => can(ctx, "ai:use", { workspaceId, projectId: project.id }))
    .map(({ id, key, name, archivedAt, chatName }) => ({ id, key, name, archived: archivedAt !== null, assistantName: chatName }));
}
