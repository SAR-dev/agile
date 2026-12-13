import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { notificationType } from "@/db/schema/enums";
import { notificationPrefs, userSettings, users } from "@/db/schema/identity";
import { isLocale, type Locale } from "@/i18n/config";
import { ValidationError } from "@/lib/errors";
import type { NotificationView } from "@/lib/notifications/types";
import type { Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";

export type Digest = "off" | "daily";
export type Channel = "inApp" | "email";
export type PreferenceChannel = { inApp: boolean; email: boolean };
export type PreferencesView = { timezone: string; locale: Locale | null; emailDigest: Digest; types: Record<string, PreferenceChannel> };

/**
 * Every notification type the user can toggle. Derived from the pgEnum so
 * new types are pref-controllable by default instead of silently locked on
 * (tests/preferences/parity.test.ts pins this against the catalog enums).
 */
const TYPES: readonly NotificationView["type"][] = notificationType.enumValues;
const KNOWN = new Set<string>(TYPES);

function validType(type: string): type is NotificationView["type"] {
  return KNOWN.has(type);
}

/** Name + timezone in one transaction, keyed by the session user. */
export async function updateProfile(ctx: Ctx, input: { name: string; timezone: string }): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(users).set({ name: input.name, updatedAt: now() }).where(eq(users.id, ctx.userId));
    await tx
      .insert(userSettings)
      .values({ userId: ctx.userId, timezone: input.timezone })
      .onConflictDoUpdate({ target: userSettings.userId, set: { timezone: input.timezone } });
  });
}

/** Preferences are keyed by the session user, never by a client-supplied user id. */
export async function listPreferences(ctx: Ctx): Promise<PreferencesView> {
  const [settings] = await db
    .select({ timezone: userSettings.timezone, locale: userSettings.locale, emailDigest: userSettings.emailDigest })
    .from(userSettings)
    .where(eq(userSettings.userId, ctx.userId))
    .limit(1);
  const rows = await db
    .select({ type: notificationPrefs.type, inApp: notificationPrefs.inApp, email: notificationPrefs.email })
    .from(notificationPrefs)
    .where(eq(notificationPrefs.userId, ctx.userId));
  const byType = new Map(rows.map((row) => [row.type, { inApp: row.inApp, email: row.email }]));
  const types: Record<string, PreferenceChannel> = {};
  for (const type of TYPES) types[type] = byType.get(type) ?? { inApp: true, email: true };
  return {
    timezone: settings?.timezone ?? "UTC",
    locale: isLocale(settings?.locale) ? settings.locale : null,
    emailDigest: settings?.emailDigest ?? "off",
    types,
  };
}

/** Stores the UI language for the session user (null means "follow the browser"). */
export async function updateLocale(ctx: Ctx, locale: Locale | null): Promise<void> {
  await db.insert(userSettings).values({ userId: ctx.userId, locale }).onConflictDoUpdate({ target: userSettings.userId, set: { locale } });
}

/** Whether the caller has an SSO identity linked (sign-in itself stays email-code based). */
export async function getOidcLinkStatus(ctx: Ctx): Promise<{ linked: boolean }> {
  const [user] = await db.select({ oidcSubject: users.oidcSubject }).from(users).where(eq(users.id, ctx.userId)).limit(1);
  return { linked: Boolean(user?.oidcSubject) };
}

/** Removes the SSO link; email-code sign-in is unaffected (it never depended on it). */
export async function unlinkOidcIdentity(ctx: Ctx): Promise<void> {
  await db.update(users).set({ oidcSubject: null }).where(eq(users.id, ctx.userId));
}

export async function updatePreference(ctx: Ctx, type: string, channel: Channel, enabled: boolean): Promise<void> {
  if (!validType(type)) throw new ValidationError("Invalid notification type", { type: "invalid" });
  await db
    .insert(notificationPrefs)
    .values({
      userId: ctx.userId,
      type,
      inApp: channel === "inApp" ? enabled : true,
      email: channel === "email" ? enabled : true,
    })
    .onConflictDoUpdate({
      target: [notificationPrefs.userId, notificationPrefs.type],
      set: channel === "inApp" ? { inApp: enabled } : { email: enabled },
    });
}

export async function updateDigest(ctx: Ctx, digest: Digest): Promise<void> {
  if (digest !== "off" && digest !== "daily") throw new ValidationError("Invalid digest setting", { digest: "invalid" });
  await db
    .insert(userSettings)
    .values({ userId: ctx.userId, emailDigest: digest })
    .onConflictDoUpdate({ target: userSettings.userId, set: { emailDigest: digest } });
}
