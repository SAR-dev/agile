import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { workspaceAiSettings } from "@/db/schema/ai";
import { users } from "@/db/schema/identity";
import { logAdminAction } from "@/lib/admin/audit";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { ConflictError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { AI_RATE_LIMITS } from "./constants";
import type { AiSettingsSaveInput } from "./schemas";
import { decryptAiKey, encryptAiKey } from "./secret";

/** The public shape: the key is write-only, so only `hasApiKey` is exposed. */
export type AiSettingsView = {
  baseUrl: string | null;
  model: string | null;
  enabled: boolean;
  supportsImages: boolean;
  allowPdfUploads: boolean;
  hasApiKey: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
};

/** Internal shape for the assist path; never returned to a client. */
export type AiSettingsInternal = {
  workspaceId: string;
  baseUrl: string;
  model: string;
  apiKey: string | null;
  enabled: boolean;
  supportsImages: boolean;
};

const EMPTY_VIEW: AiSettingsView = {
  baseUrl: null,
  model: null,
  enabled: false,
  supportsImages: false,
  allowPdfUploads: false,
  hasApiKey: false,
  updatedAt: null,
  updatedByName: null,
};

function hostOf(baseUrl: string): string | null {
  try {
    return new URL(baseUrl).host;
  } catch {
    return null;
  }
}

/** Audit details never contain the key or the URL path. */
async function logAiSettingsChange(ctx: Ctx, action: string, workspaceId: string, detail: Record<string, unknown>): Promise<void> {
  await logAdminAction(ctx, action, "workspace", workspaceId, detail);
}

async function publicRow(workspaceId: string) {
  const [row] = await db
    .select({
      baseUrl: workspaceAiSettings.baseUrl,
      model: workspaceAiSettings.model,
      hasApiKey: workspaceAiSettings.apiKeyEnc,
      enabled: workspaceAiSettings.enabled,
      supportsImages: workspaceAiSettings.supportsImages,
      allowPdfUploads: workspaceAiSettings.allowPdfUploads,
      updatedAt: workspaceAiSettings.updatedAt,
      updatedByName: users.name,
    })
    .from(workspaceAiSettings)
    .innerJoin(users, eq(workspaceAiSettings.updatedBy, users.id))
    .where(eq(workspaceAiSettings.workspaceId, workspaceId))
    .limit(1);
  return row ?? null;
}

async function internalRow(workspaceId: string) {
  const [row] = await db.select().from(workspaceAiSettings).where(eq(workspaceAiSettings.workspaceId, workspaceId)).limit(1);
  return row ?? null;
}

export async function getSettings(workspaceId: string): Promise<AiSettingsView> {
  const row = await publicRow(workspaceId);
  if (!row) return EMPTY_VIEW;
  return {
    baseUrl: row.baseUrl,
    model: row.model,
    enabled: row.enabled,
    supportsImages: row.supportsImages,
    allowPdfUploads: row.allowPdfUploads,
    hasApiKey: row.hasApiKey !== null,
    updatedAt: row.updatedAt.toISOString(),
    updatedByName: row.updatedByName,
  };
}

/** Loads the configuration with the decrypted key for a provider call. */
export async function getInternalSettings(workspaceId: string): Promise<AiSettingsInternal | null> {
  const row = await internalRow(workspaceId);
  if (!row) return null;
  return {
    workspaceId,
    baseUrl: row.baseUrl,
    model: row.model,
    apiKey: row.apiKeyEnc ? decryptAiKey(row.apiKeyEnc, workspaceId) : null,
    enabled: row.enabled,
    supportsImages: row.supportsImages,
  };
}

export async function save(ctx: Ctx, workspaceId: string, input: AiSettingsSaveInput): Promise<AiSettingsView> {
  await checkRateLimit(`ai:save:${workspaceId}`, AI_RATE_LIMITS.save.limit, AI_RATE_LIMITS.save.windowMs);
  const existing = await internalRow(workspaceId);
  if (input.expectedUpdatedAt && existing && existing.updatedAt.toISOString() !== input.expectedUpdatedAt) {
    throw new ConflictError();
  }

  const keyState = input.apiKey ? "replaced" : input.clearApiKey ? "removed" : "kept";
  const apiKeyEnc = input.apiKey ? encryptAiKey(input.apiKey, workspaceId) : input.clearApiKey ? null : (existing?.apiKeyEnc ?? null);

  await db
    .insert(workspaceAiSettings)
    .values({
      workspaceId,
      baseUrl: input.baseUrl,
      model: input.model,
      apiKeyEnc,
      enabled: existing?.enabled ?? false,
      createdBy: ctx.userId,
      updatedBy: ctx.userId,
    })
    .onConflictDoUpdate({
      target: workspaceAiSettings.workspaceId,
      set: { baseUrl: input.baseUrl, model: input.model, apiKeyEnc, updatedBy: ctx.userId, updatedAt: now() },
    });

  const changed = [
    ...(existing && existing.baseUrl !== input.baseUrl ? ["baseUrl"] : []),
    ...(existing && existing.model !== input.model ? ["model"] : []),
    ...(keyState !== "kept" ? ["key"] : []),
  ];
  await logAiSettingsChange(ctx, "ai_settings:update", workspaceId, {
    changed,
    host: hostOf(input.baseUrl),
    model: input.model,
    enabled: existing?.enabled ?? false,
    key: keyState,
  });
  return getSettings(workspaceId);
}

export async function setEnabled(ctx: Ctx, workspaceId: string, enabled: boolean): Promise<AiSettingsView> {
  await checkRateLimit(`ai:save:${workspaceId}`, AI_RATE_LIMITS.save.limit, AI_RATE_LIMITS.save.windowMs);
  const existing = await internalRow(workspaceId);
  if (!existing) throw new ValidationError({ key: "ai.notConfigured" });
  await db
    .update(workspaceAiSettings)
    .set({ enabled, updatedBy: ctx.userId, updatedAt: now() })
    .where(eq(workspaceAiSettings.workspaceId, workspaceId));
  await logAiSettingsChange(ctx, enabled ? "ai_settings:enable" : "ai_settings:disable", workspaceId, {
    host: hostOf(existing.baseUrl),
    model: existing.model,
  });
  return getSettings(workspaceId);
}

/** Which files, besides text, people may attach in project chat. An omitted choice is left as it is. */
export async function setUploads(
  ctx: Ctx,
  workspaceId: string,
  choice: { supportsImages?: boolean; allowPdfUploads?: boolean },
): Promise<AiSettingsView> {
  await checkRateLimit(`ai:save:${workspaceId}`, AI_RATE_LIMITS.save.limit, AI_RATE_LIMITS.save.windowMs);
  const existing = await internalRow(workspaceId);
  if (!existing) throw new ValidationError({ key: "ai.notConfigured" });
  const change = {
    ...(choice.supportsImages !== undefined ? { supportsImages: choice.supportsImages } : {}),
    ...(choice.allowPdfUploads !== undefined ? { allowPdfUploads: choice.allowPdfUploads } : {}),
  };
  await db
    .update(workspaceAiSettings)
    .set({ ...change, updatedBy: ctx.userId, updatedAt: now() })
    .where(eq(workspaceAiSettings.workspaceId, workspaceId));
  await logAiSettingsChange(ctx, "ai_settings:uploads", workspaceId, change);
  return getSettings(workspaceId);
}

export async function remove(ctx: Ctx, workspaceId: string): Promise<void> {
  await checkRateLimit(`ai:save:${workspaceId}`, AI_RATE_LIMITS.save.limit, AI_RATE_LIMITS.save.windowMs);
  const existing = await internalRow(workspaceId);
  if (!existing) return;
  await db.delete(workspaceAiSettings).where(eq(workspaceAiSettings.workspaceId, workspaceId));
  await logAiSettingsChange(ctx, "ai_settings:delete", workspaceId, { host: hostOf(existing.baseUrl), model: existing.model });
}

/** Records a Test connection attempt: outcome and status only, never the key or a body. */
export async function auditConnectionTest(ctx: Ctx, settings: AiSettingsInternal, detail: { ok: boolean; status?: number }): Promise<void> {
  await logAiSettingsChange(ctx, "ai_settings:test", settings.workspaceId, {
    host: hostOf(settings.baseUrl),
    model: settings.model,
    ...detail,
  });
}
