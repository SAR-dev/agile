"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { localeCookie } from "@/i18n/config";
import type { ActionResult } from "@/lib/action-result";
import { rotateFeedToken } from "@/lib/feeds/service";
import * as service from "@/lib/preferences/service";
import { confirmAvatarUpload, removeAvatar, requestAvatarUpload } from "@/lib/profile/avatar-service";
import { editableProfileFields, profileDetailsSchema } from "@/lib/profile/details";
import { confirmAvatarUploadSchema, requestAvatarUploadSchema } from "@/lib/profile/schemas";
import { THEME_CHOICES } from "@/lib/theme";
import { setThemeCookie } from "@/lib/theme/server";
import { isTimeZone } from "@/lib/timezone";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

const preferenceSchema = z.object({
  type: z.enum([
    "assigned",
    "mentioned",
    "replied",
    "commented",
    "status_changed",
    "page_commented",
    "due_soon",
    "role_changed",
    "automation",
  ]),
  channel: z.enum(["inApp", "email"]),
  enabled: z.boolean(),
});
const digestSchema = z.object({ digest: z.enum(["off", "daily"]) });
const localeSchema = z.object({ locale: z.enum(["en", "ja"]).nullable() });
const projectLandingSchema = z.object({ landing: z.enum(["overview", "board"]) });
const themeSchema = z.object({ theme: z.enum(THEME_CHOICES) });
const timezoneSchema = z.string().max(64).refine(isTimeZone, "Invalid timezone");
const timezoneOnlySchema = z.object({ timezone: timezoneSchema });
const profileSchema = z.object({
  name: z.string().trim().min(1).max(80),
  timezone: timezoneSchema,
});

export async function updateProfileAction(input: unknown): Promise<ActionResult<{ name: string; timezone: string }>> {
  return runAction(async () => {
    const data = profileSchema.parse(input);
    const ctx = await requireCtx();
    await service.updateProfile(ctx, data);
    refreshWorkspacePages();
    return { name: data.name, timezone: data.timezone };
  });
}

/** Saves the timezone alone, for the "your computer is on another timezone" alert. */
export async function updateTimezoneAction(input: unknown): Promise<ActionResult<{ timezone: string }>> {
  return runAction(async () => {
    const data = timezoneOnlySchema.parse(input);
    const ctx = await requireCtx();
    await service.updateTimezone(ctx, data.timezone);
    // Every signed-in layout reads it, not only the workspace pages.
    revalidatePath("/", "layout");
    return data;
  });
}

export async function requestAvatarUploadAction(
  input: unknown,
): Promise<ActionResult<{ storageKey: string; uploadUrl: string; contentType: string }>> {
  return runAction(async () => {
    const data = requestAvatarUploadSchema.parse(input);
    const ctx = await requireCtx();
    return requestAvatarUpload(ctx, data);
  });
}

export async function confirmAvatarUploadAction(input: unknown): Promise<ActionResult<{ avatarKey: string; avatarUrl: string | null }>> {
  return runAction(async () => {
    const data = confirmAvatarUploadSchema.parse(input);
    const ctx = await requireCtx();
    const result = await confirmAvatarUpload(ctx, data.storageKey);
    revalidatePath("/", "layout");
    return result;
  });
}

export async function removeAvatarAction(): Promise<ActionResult<{ avatarKey: null; avatarUrl: null }>> {
  return runAction(async () => {
    const ctx = await requireCtx();
    const result = await removeAvatar(ctx);
    revalidatePath("/", "layout");
    return result;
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

/** Saves the colour theme and mirrors it to the cookie so signed-out pages follow it too. */
export async function updateThemeAction(input: unknown): Promise<ActionResult<{ theme: (typeof THEME_CHOICES)[number] }>> {
  return runAction(async () => {
    const data = themeSchema.parse(input);
    const ctx = await requireCtx();
    await service.updateTheme(ctx, data.theme);
    await setThemeCookie(data.theme);
    revalidatePath("/", "layout");
    return { theme: data.theme };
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

/** What `/p/KEY` opens for the caller (D2): Overview, or the Board for board-first users. */
export async function updateProjectLandingAction(input: unknown): Promise<ActionResult<{ landing: "overview" | "board" }>> {
  return runAction(async () => {
    const data = projectLandingSchema.parse(input);
    const ctx = await requireCtx();
    await service.updateProjectLanding(ctx, data.landing);
    refreshWorkspacePages();
    return { landing: data.landing };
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

/** Rotates the caller's calendar feed token; the plaintext returns once and the old link dies immediately. */
export async function rotateFeedTokenAction(): Promise<ActionResult<{ token: string }>> {
  return runAction(async () => {
    const ctx = await requireCtx();
    const token = await rotateFeedToken(ctx);
    return { token };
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

export async function updateProfileDetailsAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = profileDetailsSchema.parse(input);
    const ctx = await requireCtx();
    // The title is assigned by a system admin (/admin/users); a profile save never changes it.
    const editable = editableProfileFields(data);
    await db
      .update(users)
      .set({ ...editable, updatedAt: new Date() })
      .where(eq(users.id, ctx.userId));
    refreshWorkspacePages();
    return null;
  });
}
