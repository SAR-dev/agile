import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { notificationType, projectLanding } from "@/db/schema/enums";
import { notificationPrefs, userSettings, users } from "@/db/schema/identity";
import { isLocale, type Locale } from "@/i18n/config";
import { ValidationError } from "@/lib/errors";
import type { NotificationView } from "@/lib/notifications/types";
import type { Ctx } from "@/lib/permissions/can";
import { DEFAULT_THEME, type Theme } from "@/lib/theme";
import { now } from "@/lib/time";

export type Digest = "off" | "daily";
export type Channel = "inApp" | "email";
export type PreferenceChannel = { inApp: boolean; email: boolean };
/** What `/p/KEY` opens for this user (D2); derived from the pgEnum so schema and UI stay in step. */
export type ProjectLanding = (typeof projectLanding.enumValues)[number];
export type PreferencesView = {
  timezone: string;
  locale: Locale | null;
  theme: Theme;
  emailDigest: Digest;
  projectLanding: ProjectLanding;
  types: Record<string, PreferenceChannel>;
};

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

/** The timezone alone, keyed by the session user. */
export async function updateTimezone(ctx: Ctx, timezone: string): Promise<void> {
  await db
    .insert(userSettings)
    .values({ userId: ctx.userId, timezone })
    .onConflictDoUpdate({ target: userSettings.userId, set: { timezone } });
}

/** Preferences are keyed by the session user, never by a client-supplied user id. */
export async function listPreferences(ctx: Ctx): Promise<PreferencesView> {
  const [settings] = await db
    .select({
      timezone: userSettings.timezone,
      locale: userSettings.locale,
      theme: userSettings.theme,
      emailDigest: userSettings.emailDigest,
      projectLanding: userSettings.projectLanding,
    })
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
    theme: settings?.theme ?? DEFAULT_THEME,
    emailDigest: settings?.emailDigest ?? "off",
    projectLanding: settings?.projectLanding ?? "overview",
    types,
  };
}

/** Stores what `/p/KEY` opens for the session user (D2). */
export async function updateProjectLanding(ctx: Ctx, landing: ProjectLanding): Promise<void> {
  if (!projectLanding.enumValues.includes(landing)) throw new ValidationError("Invalid landing page", { landing: "invalid" });
  await db
    .insert(userSettings)
    .values({ userId: ctx.userId, projectLanding: landing })
    .onConflictDoUpdate({ target: userSettings.userId, set: { projectLanding: landing } });
}

/** What `/p/KEY` opens for the session user; Overview unless they opted into the Board. */
export async function getProjectLanding(ctx: Ctx): Promise<ProjectLanding> {
  const [row] = await db
    .select({ projectLanding: userSettings.projectLanding })
    .from(userSettings)
    .where(eq(userSettings.userId, ctx.userId))
    .limit(1);
  return row?.projectLanding ?? "overview";
}

/** Stores the UI language for the session user (null means "follow the browser"). */
export async function updateLocale(ctx: Ctx, locale: Locale | null): Promise<void> {
  await db.insert(userSettings).values({ userId: ctx.userId, locale }).onConflictDoUpdate({ target: userSettings.userId, set: { locale } });
}

/** Stores the UI colour theme for the session user. */
export async function updateTheme(ctx: Ctx, theme: Theme): Promise<void> {
  await db.insert(userSettings).values({ userId: ctx.userId, theme }).onConflictDoUpdate({ target: userSettings.userId, set: { theme } });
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
