"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { db } from "@/db/index";
import { userSettings, users } from "@/db/schema/identity";
import { localeCookie } from "@/i18n/config";
import type { ActionResult } from "@/lib/action-result";
import * as service from "@/lib/preferences/service";
import { now } from "@/lib/time";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

const preferenceSchema = z.object({
  type: z.enum(["assigned", "mentioned", "replied", "commented", "status_changed", "page_commented"]),
  channel: z.enum(["inApp", "email"]),
  enabled: z.boolean(),
});
const digestSchema = z.object({ digest: z.enum(["off", "daily"]) });
const localeSchema = z.object({ locale: z.enum(["en", "ja"]).nullable() });
const profileSchema = z.object({
  name: z.string().trim().min(1).max(80),
  timezone: z
    .string()
    .min(1)
    .max(64)
    .regex(/^(UTC|[A-Za-z_]+\/[A-Za-z_+-]+)$/, "Invalid timezone"),
});

export async function updateProfileAction(input: unknown): Promise<ActionResult<{ name: string; timezone: string }>> {
  return runAction(async () => {
    const data = profileSchema.parse(input);
    const ctx = await requireCtx();
    await db.update(users).set({ name: data.name, updatedAt: now() }).where(eq(users.id, ctx.userId));
    await db
      .insert(userSettings)
      .values({ userId: ctx.userId, timezone: data.timezone })
      .onConflictDoUpdate({ target: userSettings.userId, set: { timezone: data.timezone } });
    refreshWorkspacePages();
    return { name: data.name, timezone: data.timezone };
  });
}

/**
 * Saves the UI language and mirrors it to the cookie so signed-out pages follow it too.
 * `null` clears the setting: the browser language applies again.
 */
export async function updateLocaleAction(input: unknown): Promise<ActionResult<{ locale: "en" | "ja" | null }>> {
  return runAction(async () => {
    const data = localeSchema.parse(input);
    const ctx = await requireCtx();
    await service.updateLocale(ctx, data.locale);
    const store = await cookies();
    if (data.locale) store.set(localeCookie, data.locale, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
    else store.delete(localeCookie);
    revalidatePath("/", "layout");
    return { locale: data.locale };
  });
}

export async function updateNotificationPreferenceAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = preferenceSchema.parse(input);
    const ctx = await requireCtx();
    await service.updatePreference(ctx, data.type, data.channel, data.enabled);
    revalidatePath("/account/notifications");
    return null;
  });
}

export async function updateDigestAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = digestSchema.parse(input);
    const ctx = await requireCtx();
    await service.updateDigest(ctx, data.digest);
    revalidatePath("/account/notifications");
    return null;
  });
}

/** Removes the caller's SSO identity link (email-code sign-in keeps working). */
export async function unlinkOidcAction(): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requireCtx();
    await service.unlinkOidcIdentity(ctx);
    revalidatePath("/account/security");
    return null;
  });
}
