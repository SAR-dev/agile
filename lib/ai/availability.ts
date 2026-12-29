import "server-only";
import { type Ctx, can } from "@/lib/permissions/can";
import { getSettings } from "./settings-service";

/** Whether to show the AI chat at all: AI is on for the workspace and the person may use it. Fails closed. */
export async function canUseAiChat(ctx: Ctx, workspaceId: string): Promise<boolean> {
  if (!can(ctx, "ai:use", { workspaceId })) return false;
  const settings = await getSettings(workspaceId).catch(() => null);
  return Boolean(settings?.enabled);
}
