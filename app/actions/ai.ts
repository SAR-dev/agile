"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import { isLocale } from "@/i18n/config";
import type { ActionResult } from "@/lib/action-result";
import { testConnection } from "@/lib/ai/client";
import { AI_RATE_LIMITS, INPUT_LIMITS } from "@/lib/ai/constants";
import { aiEnabledSchema, aiSettingsSaveSchema, aiSettingsSlugSchema, aiUploadsSchema } from "@/lib/ai/schemas";
import * as aiService from "@/lib/ai/service";
import * as service from "@/lib/ai/settings-service";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { assertCan } from "@/lib/permissions/can";
import { ticketByKey } from "@/lib/tickets/lookup";
import { getByKey } from "@/lib/tickets/read-model";
import { getPage } from "@/lib/wiki/read-model";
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

export async function setAiUploadsAction(input: unknown): Promise<ActionResult<service.AiSettingsView>> {
  return runAction(async () => {
    const data = aiUploadsSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    assertCan(ctx, "workspace:manage", { workspaceId: workspace.id });
    const view = await service.setUploads(ctx, workspace.id, data);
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

const assistSchema = z.object({
  workspaceId: z.uuid(),
  ticketKey: z.string().min(3).max(40),
  currentText: z.string().max(INPUT_LIMITS.currentText).optional(),
  instruction: z.string().max(INPUT_LIMITS.instruction).optional(),
});

/**
 * Drafts an ticket description. The output language is the request locale,
 * resolved here on the server: the input has no locale field.
 */
export async function assistTicketDescriptionAction(input: unknown): Promise<ActionResult<{ text: string }>> {
  return runAction(async () => {
    const data = assistSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "ai:use", { workspaceId: data.workspaceId });
    const ticket = await getByKey(ctx, data.workspaceId, data.ticketKey);
    // Asserts `ticket:edit` against the ticket's project: viewers may not draft.
    await ticketByKey(ctx, data.workspaceId, data.ticketKey, "ticket:edit");
    await checkRateLimit(`ai:use:${ctx.userId}`, AI_RATE_LIMITS.useUser.limit, AI_RATE_LIMITS.useUser.windowMs);
    await checkRateLimit(`ai:use:ws:${data.workspaceId}`, AI_RATE_LIMITS.useWorkspace.limit, AI_RATE_LIMITS.useWorkspace.windowMs);
    const requestLocale = await getLocale();
    return aiService.draftTicketDescription(data.workspaceId, {
      ticketKey: data.ticketKey,
      type: ticket.type,
      status: ticket.status,
      title: ticket.title,
      currentText: data.currentText,
      instruction: data.instruction,
      outputLocale: isLocale(requestLocale) ? requestLocale : "en",
    });
  });
}

const summarySchema = z.object({
  workspaceId: z.uuid(),
  spaceKey: z.string().min(1).max(40),
  pageId: z.uuid(),
  currentText: z.string().max(INPUT_LIMITS.currentText).optional(),
  instruction: z.string().max(INPUT_LIMITS.instruction).optional(),
});

/** Summarises a wiki page; `page.canEdit` (restriction-aware) enforces edit access. */
export async function assistPageSummaryAction(input: unknown): Promise<ActionResult<{ text: string }>> {
  return runAction(async () => {
    const data = summarySchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "ai:use", { workspaceId: data.workspaceId });
    // Summarising is not a read of the page: no view count.
    const page = await getPage(ctx, data.workspaceId, data.spaceKey, data.pageId, { countView: false });
    if (!page.canEdit) throw new ForbiddenError("Forbidden");
    await checkRateLimit(`ai:use:${ctx.userId}`, AI_RATE_LIMITS.useUser.limit, AI_RATE_LIMITS.useUser.windowMs);
    await checkRateLimit(`ai:use:ws:${data.workspaceId}`, AI_RATE_LIMITS.useWorkspace.limit, AI_RATE_LIMITS.useWorkspace.windowMs);
    const requestLocale = await getLocale();
    return aiService.summariseWikiPage(data.workspaceId, {
      title: page.title,
      text: data.currentText ?? "",
      outputLocale: isLocale(requestLocale) ? requestLocale : "en",
    });
  });
}
