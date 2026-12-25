import { and, asc, count, desc, eq, gte, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { notificationPrefs, userSettings, users } from "@/db/schema/identity";
import { notifications } from "@/db/schema/notifications";
import { tickets as ticketsTable, ticketWatchers } from "@/db/schema/tickets";
import { pagePermissions, pages as pagesTable, spaceMembers, spaces } from "@/db/schema/wiki";
import { notificationEmail } from "@/emails";
import { resolveLocale } from "@/i18n/resolve";
import { sendNotificationEmail, sendRawEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { sendJob } from "@/lib/jobs/boss";
import { logger } from "@/lib/logger";
import { type Ctx, effectiveProjectRole } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { now } from "@/lib/time";
import { pageAccessOf } from "@/lib/wiki/shared";
import { notificationDetails, notificationMessage } from "./email-details";
import { publishNotification } from "./realtime";
import { IN_APP_ONLY_TYPES, type NotificationView } from "./types";

export type NotifyInput = {
  userId: string;
  workspaceId: string;
  actorId: string;
  type: NotificationView["type"];
  ticketId?: string;
  commentId?: string;
  pageId?: string;
  pageCommentId?: string;
  payload?: Record<string, unknown>;
  /**
   * Fold a burst into one inbox row: when the recipient already has an unread, un-archived notification of
   * this type whose `payload[key]` equals this one's, created within `windowMinutes`, that row is refreshed
   * in place (payload, actor, time) instead of adding another. The email still goes out for each change
   * from the refreshed row, so it never carries a stale value.
   */
  coalesce?: { key: string; windowMinutes: number };
};

type PendingRow = { id: string; userId: string; workspaceId: string; type: NotificationView["type"] };
/** `notificationId` is set for a single notification; digest jobs batch many rows and omit it. */
export type EmailJobData = { to: string; subject: string; text: string; html: string; notificationId?: string };

/** Users watching at least this many tickets get watcher activity batched into the grouped digest instead of per-comment emails (F8). */
export const HEAVY_WATCHER_THRESHOLD = 10;

export async function isHeavyWatcher(userId: string): Promise<boolean> {
  const [row] = await db.select({ value: count() }).from(ticketWatchers).where(eq(ticketWatchers.userId, userId));
  return Number(row?.value ?? 0) >= HEAVY_WATCHER_THRESHOLD;
}

/** `and()` is typed as possibly undefined for empty input; these calls always have conditions. */
function allOf(...conditions: SQL[]): SQL {
  return and(...conditions) as SQL;
}

/**
 * Shared by immediate notifications and the scheduled digest. Returns true
 * when the mail was sent (sweep mode) or queued (boss mode); false when
 * sending/queueing failed, so callers that pre-claimed rows can release
 * them back to pending for the next sweep instead of losing the mail.
 */
export async function enqueueEmail(data: EmailJobData): Promise<boolean> {
  try {
    if (env.JOB_DISPATCH === "sweep") {
      // Serverless mode: send directly from this process (digest rows are
      // already claimed by sendDailyDigests before they reach here).
      const sent = await sendRawEmail(data.to, { subject: data.subject, text: data.text, html: data.html });
      if (sent && data.notificationId) {
        await db
          .update(notifications)
          .set({ emailedAt: now(), emailPending: false })
          .where(and(eq(notifications.id, data.notificationId), isNull(notifications.emailedAt)));
      }
      return sent;
    }
    await sendJob("email.send", data, { retryLimit: 5, retryDelay: 60, retryBackoff: true, expireInSeconds: 120 });
    return true;
  } catch (error) {
    logger.error({ err: error, notificationId: data.notificationId }, "could not queue notification email");
    return false;
  }
}

/**
 * Send-time access re-check for queued mail: a recipient removed from the
 * workspace, unlisted from a restricted project, or stripped of page
 * access after the notification was queued must not receive its title or
 * excerpt. Returns the subset of rows the user can still open. Results
 * are cached per (ticket/page) within one sweep run.
 */
export async function filterViewableByUser(
  userId: string,
  rows: readonly { id: string; workspaceId: string; ticketId: string | null; pageId: string | null }[],
): Promise<Set<string>> {
  const ctx: Ctx = await loadCtxForUser(userId);
  if (ctx.memberships.size === 0) return new Set();
  const viewable = new Set<string>();
  const ticketCache = new Map<string, boolean>();
  const pageCache = new Map<string, boolean>();
  for (const row of rows) {
    if (row.ticketId) {
      if (!ticketCache.has(row.ticketId)) {
        const [ticket] = await db
          .select({ projectId: ticketsTable.projectId })
          .from(ticketsTable)
          .where(eq(ticketsTable.id, row.ticketId))
          .limit(1);
        ticketCache.set(
          row.ticketId,
          ticket ? effectiveProjectRole(ctx, { workspaceId: row.workspaceId, projectId: ticket.projectId }) !== null : false,
        );
      }
      if (ticketCache.get(row.ticketId)) viewable.add(row.id);
    } else if (row.pageId) {
      if (!pageCache.has(row.pageId)) {
        const [found] = await db
          .select({
            defaultAccess: spaces.defaultAccess,
            memberAccess: spaceMembers.access,
            inheritSpaceAccess: pagesTable.inheritSpaceAccess,
            grantAccess: pagePermissions.access,
          })
          .from(pagesTable)
          .innerJoin(spaces, eq(spaces.id, pagesTable.spaceId))
          .leftJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, userId)))
          .leftJoin(pagePermissions, and(eq(pagePermissions.pageId, pagesTable.id), eq(pagePermissions.userId, userId)))
          .where(eq(pagesTable.id, row.pageId))
          .limit(1);
        pageCache.set(
          row.pageId,
          found
            ? pageAccessOf(ctx, row.workspaceId, {
                space: { defaultAccess: found.defaultAccess },
                memberAccess: found.memberAccess,
                inheritSpaceAccess: found.inheritSpaceAccess,
                grantAccess: found.grantAccess,
              }) !== "none"
            : false,
        );
      }
      if (pageCache.get(row.pageId)) viewable.add(row.id);
    } else {
      viewable.add(row.id);
    }
  }
  return viewable;
}

/**
 * Creates one in-app notification and, when the recipient's email preference
 * allows it and they are not on a digest, queues a ready-to-send email job.
 * The caller is responsible for checking access before calling this.
 */
export async function notifyUser(input: NotifyInput): Promise<void> {
  const [recipient] = await db
    .select({ email: users.email, deactivatedAt: users.deactivatedAt, systemRole: users.systemRole })
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1);
  if (!recipient) {
    logger.warn({ userId: input.userId }, "notification recipient not found");
    return;
  }
  // Every notification here carries workspace content. System admins get none,
  // so a leftover membership, watch or grant cannot leak a title to them.
  if (recipient.deactivatedAt || recipient.systemRole === "admin") return;
  const [pref] = await db
    .select({ inApp: notificationPrefs.inApp, email: notificationPrefs.email })
    .from(notificationPrefs)
    .where(and(eq(notificationPrefs.userId, input.userId), eq(notificationPrefs.type, input.type)))
    .limit(1);
  const [settings] = await db
    .select({ digest: userSettings.emailDigest, locale: userSettings.locale })
    .from(userSettings)
    .where(eq(userSettings.userId, input.userId))
    .limit(1);
  const emailEnabled = !IN_APP_ONLY_TYPES.has(input.type) && (pref?.email ?? true);
  if (!(pref?.inApp ?? true) && !emailEnabled) return;

  const subject = input.coalesce ? input.payload?.[input.coalesce.key] : undefined;
  let created: { id: string } | undefined;
  await db.transaction(async (tx) => {
    if (input.coalesce && typeof subject === "string") {
      // Serialize coalescing per (recipient, workspace, type, subject): two
      // producers racing on the same burst must see each other's row instead
      // of both inserting a fresh notification.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`notify-coalesce:${input.userId}:${input.workspaceId}:${input.type}:${subject}`}))`,
      );
      const since = new Date(now().getTime() - input.coalesce.windowMinutes * 60_000);
      const [existing] = await tx
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          allOf(
            eq(notifications.userId, input.userId),
            eq(notifications.workspaceId, input.workspaceId),
            eq(notifications.type, input.type),
            isNull(notifications.readAt),
            isNull(notifications.archivedAt),
            gte(notifications.createdAt, since),
            sql`${notifications.payload} ->> ${input.coalesce.key} = ${subject}`,
          ),
        )
        .orderBy(desc(notifications.createdAt))
        .limit(1);
      if (existing) {
        await tx
          .update(notifications)
          .set({
            actorId: input.actorId,
            payload: input.payload ?? null,
            emailPending: emailEnabled,
            emailedAt: null,
            snoozedUntil: null,
            createdAt: now(),
          })
          .where(eq(notifications.id, existing.id));
        created = existing;
      }
    }
    if (!created) {
      [created] = await tx
        .insert(notifications)
        .values({
          userId: input.userId,
          workspaceId: input.workspaceId,
          actorId: input.actorId,
          type: input.type,
          ticketId: input.ticketId ?? null,
          commentId: input.commentId ?? null,
          pageId: input.pageId ?? null,
          pageCommentId: input.pageCommentId ?? null,
          payload: input.payload ?? null,
          emailPending: emailEnabled,
          createdAt: now(),
        })
        .returning({ id: notifications.id });
    }
  });
  if (created) {
    await publishNotification(input.userId, {
      id: created.id,
      workspaceId: input.workspaceId,
      type: input.type,
      createdAt: now().toISOString(),
    });
  }
  // Immediate email is skipped for daily-digest users, and for heavy watchers
  // on watched-ticket comments: those batch into the grouped digest (F8).
  const batched =
    (settings?.digest ?? "off") === "daily" || (input.type === "commented" && emailEnabled && (await isHeavyWatcher(input.userId)));
  if (!created || !emailEnabled || batched) return;
  // Sweep mode: the row stays email_pending for the /api/jobs/email-catchup
  // cron, which replays pending rows exactly like the worker catch-up pass.
  if (env.JOB_DISPATCH === "sweep") return;

  const [row] = await notificationDetails(allOf(eq(notifications.id, created.id), eq(notifications.workspaceId, input.workspaceId)));
  if (!row) return;
  // Access can be revoked between the producer's check and this send.
  if (!(await filterViewableByUser(input.userId, [row])).has(row.id)) {
    await db.update(notifications).set({ emailPending: false }).where(eq(notifications.id, row.id));
    return;
  }
  const message = notificationEmail({
    ...notificationMessage(row, settings?.locale),
    locale: resolveLocale({ userLocale: settings?.locale }),
  });
  await enqueueEmail({ to: recipient.email, ...message, notificationId: created.id });
}

/**
 * Catch-up pass over pending notification emails. Failures are logged per user
 * so a broken mailbox cannot stop the rest of the queue. Returns rows handled.
 */
export async function queueNotificationEmails(): Promise<number> {
  const pending = await db
    .select({ id: notifications.id, userId: notifications.userId, workspaceId: notifications.workspaceId, type: notifications.type })
    .from(notifications)
    .where(and(eq(notifications.emailPending, true), isNull(notifications.emailedAt)))
    .orderBy(asc(notifications.createdAt))
    .limit(100);
  const grouped = new Map<string, PendingRow[]>();
  for (const row of pending) {
    const key = `${row.userId}:${row.workspaceId}`;
    const group = grouped.get(key) ?? [];
    group.push(row);
    grouped.set(key, group);
  }

  let handled = 0;
  for (const rows of grouped.values()) {
    const userId = rows[0]?.userId ?? "";
    if (!userId) continue;
    try {
      const [recipient] = await db
        .select({ email: users.email, deactivatedAt: users.deactivatedAt })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (!recipient) continue;
      if (recipient.deactivatedAt) {
        await db
          .update(notifications)
          .set({ emailPending: false })
          .where(
            inArray(
              notifications.id,
              rows.map((row) => row.id),
            ),
          );
        continue;
      }
      const [settings] = await db
        .select({ digest: userSettings.emailDigest, locale: userSettings.locale })
        .from(userSettings)
        .where(eq(userSettings.userId, userId))
        .limit(1);
      if ((settings?.digest ?? "off") === "daily") continue;
      const disabled = await db
        .select({ type: notificationPrefs.type })
        .from(notificationPrefs)
        .where(and(eq(notificationPrefs.userId, userId), eq(notificationPrefs.email, false)));
      const disabledTypes = new Set(disabled.map((row) => row.type));
      const skipped = rows.filter((row) => disabledTypes.has(row.type)).map((row) => row.id);
      if (skipped.length > 0) {
        await db.update(notifications).set({ emailPending: false }).where(inArray(notifications.id, skipped));
      }

      const ids = rows.filter((row) => !disabledTypes.has(row.type)).map((row) => row.id);
      if (ids.length === 0) continue;
      const details = await notificationDetails(
        allOf(inArray(notifications.id, ids), eq(notifications.workspaceId, rows[0]?.workspaceId ?? "")),
      );
      // Re-check access at send time: membership/project/page rights may
      // have been revoked while the row sat pending.
      const viewable = await filterViewableByUser(userId, details);
      const ready = details.filter((row) => viewable.has(row.id));
      const dropped = details.filter((row) => !viewable.has(row.id));
      if (dropped.length > 0) {
        await db
          .update(notifications)
          .set({ emailPending: false })
          .where(
            inArray(
              notifications.id,
              dropped.map((row) => row.id),
            ),
          );
      }
      // Digest users are handled by the scheduled digest job; catch-up only
      // replays individual emails that a worker failed to deliver. Only rows
      // SMTP actually accepted are marked sent; failures stay pending and
      // are retried by the next catch-up pass.
      const locale = resolveLocale({ userLocale: settings?.locale });
      let sentCount = 0;
      for (const row of ready) {
        // Claim-before-send: atomically take the row out of the pending
        // pool so a concurrent catch-up cannot send the same mail twice.
        // A failed send releases the claim back to pending for the next pass.
        const [claimed] = await db
          .update(notifications)
          .set({ emailedAt: now(), emailPending: false })
          .where(and(eq(notifications.id, row.id), eq(notifications.emailPending, true), isNull(notifications.emailedAt)))
          .returning({ id: notifications.id });
        if (!claimed) continue;
        if (await sendNotificationEmail(recipient.email, { ...notificationMessage(row, locale), locale })) {
          sentCount += 1;
        } else {
          await db
            .update(notifications)
            .set({ emailedAt: null, emailPending: true })
            .where(eq(notifications.id, row.id))
            .catch(() => undefined);
        }
      }
      handled += sentCount;
    } catch (error) {
      logger.error({ err: error, userId }, "notification email batch failed");
    }
  }
  return handled;
}
