"use server";

import type { ActionResult } from "@/lib/action-result";
import { testConnection } from "@/lib/ai/client";
import { AI_RATE_LIMITS } from "@/lib/ai/constants";
import { aiEnabledSchema, aiSettingsSaveSchema, aiSettingsSlugSchema } from "@/lib/ai/schemas";
import * as service from "@/lib/ai/settings-service";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { ValidationError } from "@/lib/errors";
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

export async function testAiConnectionAction(input: unknown): Promise<ActionResult<{ status: number }>> {
  return runAction(async () => {
    const data = aiSettingsSlugSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    assertCan(ctx, "workspace:manage", { workspaceId: workspace.id });
    await checkRateLimit(`ai:test:${workspace.id}`, AI_RATE_LIMITS.test.limit, AI_RATE_LIMITS.test.windowMs);
    const settings = await service.getInternalSettings(workspace.id);
    if (!settings) throw new ValidationError({ key: "ai.notConfigured" });
    try {
      const result = await testConnection(settings);
      await service.auditConnectionTest(ctx, settings, { ok: true, status: result.status });
      return result;
    } catch (error) {
      await service.auditConnectionTest(ctx, settings, { ok: false });
      throw error;
    }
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
