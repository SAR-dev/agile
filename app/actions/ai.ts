"use server";

import type { ActionResult } from "@/lib/action-result";
import { aiEnabledSchema, aiSettingsSaveSchema, aiSettingsSlugSchema } from "@/lib/ai/schemas";
import * as service from "@/lib/ai/settings-service";
import { assertCan } from "@/lib/permissions/can";
import { getBySlugScoped } from "@/lib/workspaces/service";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

/** Members can read the settings (read-only in the UI); only owners change them. */
export async function getAiSettingsAction(input: unknown): Promise<ActionResult<service.AiSettingsView>> {
  return runAction(async () => {
    const data = aiSettingsSlugSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    assertCan(ctx, "workspace:view", { workspaceId: workspace.id });
    return service.getSettings(workspace.id);
  });
}

export async function saveAiSettingsAction(input: unknown): Promise<ActionResult<service.AiSettingsView>> {
  return runAction(async () => {
    const data = aiSettingsSaveSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    assertCan(ctx, "workspace:manage", { workspaceId: workspace.id });
    const view = await service.save(ctx, workspace.id, data);
    refreshWorkspacePages();
    return view;
  });
}

export async function setAiEnabledAction(input: unknown): Promise<ActionResult<service.AiSettingsView>> {
  return runAction(async () => {
    const data = aiEnabledSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    assertCan(ctx, "workspace:manage", { workspaceId: workspace.id });
    const view = await service.setEnabled(ctx, workspace.id, data.enabled);
    refreshWorkspacePages();
    return view;
  });
}

export async function removeAiSettingsAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = aiSettingsSlugSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    assertCan(ctx, "workspace:manage", { workspaceId: workspace.id });
    await service.remove(ctx, workspace.id);
    refreshWorkspacePages();
    return null;
  });
}
