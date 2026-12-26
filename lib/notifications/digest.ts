import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { notificationPrefs, userSettings, users } from "@/db/schema/identity";
import { notifications } from "@/db/schema/notifications";
import { ticketWatchers } from "@/db/schema/tickets";
import { digestEmail } from "@/emails";
import { pickMessages } from "@/i18n/pick-messages";
import { resolveLocale } from "@/i18n/resolve";
import { logger } from "@/lib/logger";
import { now } from "@/lib/time";
import { enqueueEmail, filterViewableByUser, HEAVY_WATCHER_THRESHOLD } from "./bus";
import { notificationDetails, notificationMessage } from "./email-details";

const MAX_ITEMS = 50;

export type DigestResult = { users: number; sent: number; notifications: number };

type DigestMessage = ReturnType<typeof notificationMessage> & { workspaceSlug: string };

/**
 * Digests are due at 08:00 in each user's own timezone. The worker runs the job
 * hourly, so a user is due when their local hour is 8 (any minute). Unknown or
 * invalid timezone names fall back to UTC.
 */
export function isDigestHour(timezone: string, at: Date): boolean {
  try {
    const hour = Number.parseInt(
      new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", hourCycle: "h23" }).format(at),
      10,
    );
    return hour % 24 === 8;
  } catch {
    return at.getUTCHours() === 8;
  }
}

/**
 * Batches unread, email-enabled notifications into one job per user/workspace.
 * Rows are claimed atomically before enqueueing so a second run (or a second
 * worker) cannot send the same digest twice. No notifications means no mail.
 *
 * Recipients are daily-digest opt-ins plus heavy watchers (F8: users watching
 * at least HEAVY_WATCHER_THRESHOLD tickets), whose watcher activity is batched
 * into this grouped rollup instead of per-comment emails.
 */
export async function sendDailyDigests(at: Date = now(), options: { force?: boolean } = {}): Promise<DigestResult> {
  const optedIn = await db
    .select({ userId: userSettings.userId, email: users.email, locale: userSettings.locale, timezone: userSettings.timezone })
    .from(userSettings)
    .innerJoin(users, eq(users.id, userSettings.userId))
    .where(and(eq(userSettings.emailDigest, "daily"), isNull(users.deactivatedAt)));
  const heavyWatchers = await db
    .select({ userId: ticketWatchers.userId, email: users.email, locale: userSettings.locale, timezone: userSettings.timezone })
    .from(ticketWatchers)
    .innerJoin(users, eq(users.id, ticketWatchers.userId))
    .leftJoin(userSettings, eq(userSettings.userId, ticketWatchers.userId))
    .where(isNull(users.deactivatedAt))
    .groupBy(ticketWatchers.userId, users.email, userSettings.locale, userSettings.timezone)
    .having(sql`count(*) >= ${HEAVY_WATCHER_THRESHOLD}`);
  const byUser = new Map<string, { userId: string; email: string; locale: string | null; timezone: string }>();
  for (const row of [...optedIn, ...heavyWatchers]) {
    if (!byUser.has(row.userId)) byUser.set(row.userId, { ...row, timezone: row.timezone ?? "UTC" });
  }
  // force: single daily cron invocation (serverless free tiers) sends to
  // every due user in one run instead of hour-gating per timezone.
  const due = options.force ? [...byUser.values()] : [...byUser.values()].filter((row) => isDigestHour(row.timezone, at));

  const result: DigestResult = { users: due.length, sent: 0, notifications: 0 };
  for (const { userId, email, locale } of due) {
    try {
      const disabled = await db
        .select({ type: notificationPrefs.type })
        .from(notificationPrefs)
        .where(and(eq(notificationPrefs.userId, userId), eq(notificationPrefs.email, false)));
      const disabledTypes = new Set(disabled.map((row) => row.type));
      if (disabledTypes.size > 0) {
        await db
          .update(notifications)
          .set({ emailPending: false })
          .where(
            and(eq(notifications.userId, userId), eq(notifications.emailPending, true), inArray(notifications.type, [...disabledTypes])),
          );
      }

      // Already-read updates belong in the in-app history, not in an email.
      await db
        .update(notifications)
        .set({ emailPending: false })
        .where(
          and(
            eq(notifications.userId, userId),
            eq(notifications.emailPending, true),
            isNull(notifications.emailedAt),
            isNotNull(notifications.readAt),
          ),
        );

      const pending = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, userId),
            eq(notifications.emailPending, true),
            isNull(notifications.emailedAt),
            isNull(notifications.readAt),
          ),
        )
        .orderBy(asc(notifications.createdAt))
        .limit(MAX_ITEMS);
      if (pending.length === 0) continue;
      const ids = pending.map((row) => row.id);

      const claimed = await db
        .update(notifications)
        .set({ emailedAt: at, emailPending: false })
        .where(and(inArray(notifications.id, ids), eq(notifications.emailPending, true), isNull(notifications.emailedAt)))
        .returning({ id: notifications.id });
      if (claimed.length === 0) continue;

      const allDetails = await notificationDetails(
        inArray(
          notifications.id,
          claimed.map((row) => row.id),
        ),
      );
      // Access may have been revoked while rows sat pending: excluded rows
      // stay claimed (never emailed) instead of leaking titles/excerpts.
      const viewable = await filterViewableByUser(userId, allDetails);
      const details = allDetails.filter((row) => viewable.has(row.id));
      const messages = new Map<string, DigestMessage>();
      for (const row of details) {
        messages.set(row.id, { ...notificationMessage(row, locale), workspaceSlug: row.workspaceSlug });
      }
      const updateText =
        (pickMessages(resolveLocale({ userLocale: locale }), ["common"]).common as { update?: string } | undefined)?.update ?? "update";
      const groups = new Map<string, { message: DigestMessage; id: string }[]>();
      for (const row of claimed) {
        const message = messages.get(row.id);
        if (!message) continue;
        const group = groups.get(message.workspaceSlug) ?? [];
        group.push({ message, id: row.id });
        groups.set(message.workspaceSlug, group);
      }

      for (const [slug, group] of groups) {
        const items = group.map(({ message }) => ({
          actorName: message.actorName,
          type: message.type,
          target: message.ticketKey ?? message.pageTitle ?? updateText,
          href: message.href,
          groupKey: message.ticketKey ?? message.pageTitle ?? message.type,
        }));
        const queued = await enqueueEmail({
          to: email,
          ...digestEmail({
            items,
            total: group.length,
            inboxHref: `/w/${slug}/notifications`,
            locale: resolveLocale({ userLocale: locale }),
          }),
        });
        if (!queued) {
          // Sending/queueing failed: release this group's claim so the rows
          // stay pending for the next sweep instead of being lost.
          await db
            .update(notifications)
            .set({ emailedAt: null, emailPending: true })
            .where(
              and(
                inArray(
                  notifications.id,
                  group.map(({ id }) => id),
                ),
                eq(notifications.emailedAt, at),
              ),
            );
          continue;
        }
        result.sent += 1;
        result.notifications += group.length;
      }
    } catch (error) {
      logger.error({ err: error, userId }, "daily digest failed for one user");
    }
  }
  return result;
}
