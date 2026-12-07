import { and, asc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import PgBoss from "pg-boss";
import { db } from "@/db/index";
import { notificationPrefs, userSettings, users } from "@/db/schema/identity";
import { issues } from "@/db/schema/issues";
import { notifications } from "@/db/schema/notifications";
import { projects } from "@/db/schema/projects";
import { pages, spaces } from "@/db/schema/wiki";
import { workspaces } from "@/db/schema/workspaces";
import { notificationEmail } from "@/emails";
import type { NotificationEmailInput } from "@/emails/notification";
import { sendNotificationEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { now } from "@/lib/time";
import { formatIssueKey } from "@/lib/utils";
import { type NotificationView, notificationHref, payloadString } from "./types";

export type NotifyInput = {
  userId: string;
  workspaceId: string;
  actorId: string;
  type: NotificationView["type"];
  issueId?: string;
  commentId?: string;
  pageId?: string;
  pageCommentId?: string;
  payload?: Record<string, unknown>;
};

type DetailRow = {
  id: string;
  type: NotificationView["type"];
  workspaceSlug: string;
  actorName: string | null;
  issueId: string | null;
  issueNumber: number | null;
  projectKey: string | null;
  issueTitle: string | null;
  pageId: string | null;
  pageTitle: string | null;
  spaceKey: string | null;
  commentId: string | null;
  payload: Record<string, unknown> | null;
};

type PendingRow = { id: string; userId: string; workspaceId: string; type: NotificationView["type"] };
type EmailJobData = { to: string; subject: string; text: string; html: string; notificationId: string };

let boss: PgBoss | null = null;

/** `and()` is typed as possibly undefined for empty input; these calls always have conditions. */
function allOf(...conditions: SQL[]): SQL {
  return and(...conditions) as SQL;
}

async function enqueueEmail(data: EmailJobData): Promise<void> {
  try {
    if (!boss) boss = new PgBoss(env.DATABASE_URL);
    await boss.start();
    await boss.send("email.send", data);
  } catch (error) {
    logger.error({ err: error, notificationId: data.notificationId }, "could not queue notification email");
  }
}

/** Every lookup stays inside the notification's workspace; ids alone are never trusted. */
function details(condition: SQL): Promise<DetailRow[]> {
  return db
    .select({
      id: notifications.id,
      type: notifications.type,
      workspaceSlug: workspaces.slug,
      actorName: users.name,
      issueId: notifications.issueId,
      issueNumber: issues.number,
      projectKey: projects.key,
      issueTitle: issues.title,
      pageId: notifications.pageId,
      pageTitle: pages.title,
      spaceKey: spaces.key,
      commentId: notifications.commentId,
      payload: notifications.payload,
    })
    .from(notifications)
    .innerJoin(workspaces, eq(notifications.workspaceId, workspaces.id))
    .leftJoin(users, eq(notifications.actorId, users.id))
    .leftJoin(issues, eq(notifications.issueId, issues.id))
    .leftJoin(projects, and(eq(issues.projectId, projects.id), eq(projects.workspaceId, notifications.workspaceId)))
    .leftJoin(pages, eq(notifications.pageId, pages.id))
    .leftJoin(spaces, and(eq(pages.spaceId, spaces.id), eq(spaces.workspaceId, notifications.workspaceId)))
    .where(condition);
}

function messageFor(row: DetailRow): NotificationEmailInput {
  const issueKey = row.issueId && row.projectKey && row.issueNumber !== null ? formatIssueKey(row.projectKey, row.issueNumber) : null;
  const excerpt =
    payloadString(row.payload, "excerpt") ?? payloadString(row.payload, "bodyText") ?? row.issueTitle ?? row.pageTitle ?? null;
  return {
    actorName: row.actorName ?? "Someone",
    type: row.type,
    issueKey,
    issueTitle: row.issueTitle ?? payloadString(row.payload, "issueTitle"),
    pageTitle: row.pageTitle ?? payloadString(row.payload, "pageTitle"),
    excerpt,
    href: notificationHref({
      workspaceSlug: row.workspaceSlug,
      issueId: row.issueId,
      pageId: row.pageId,
      issueKey,
      spaceKey: row.spaceKey,
      commentId: row.commentId,
    }),
  };
}

/**
 * Creates one in-app notification and, when the recipient's email preference
 * allows it and they are not on a digest, queues a ready-to-send email job.
 * The caller is responsible for checking access before calling this.
 */
export async function notifyUser(input: NotifyInput): Promise<void> {
  const [recipient] = await db.select({ email: users.email }).from(users).where(eq(users.id, input.userId)).limit(1);
  if (!recipient) {
    logger.warn({ userId: input.userId }, "notification recipient not found");
    return;
  }
  const [pref] = await db
    .select({ inApp: notificationPrefs.inApp, email: notificationPrefs.email })
    .from(notificationPrefs)
    .where(and(eq(notificationPrefs.userId, input.userId), eq(notificationPrefs.type, input.type)))
    .limit(1);
  const [settings] = await db
    .select({ digest: userSettings.emailDigest })
    .from(userSettings)
    .where(eq(userSettings.userId, input.userId))
    .limit(1);
  const emailEnabled = pref?.email ?? true;
  if (!(pref?.inApp ?? true) && !emailEnabled) return;

  const [created] = await db
    .insert(notifications)
    .values({
      userId: input.userId,
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      type: input.type,
      issueId: input.issueId ?? null,
      commentId: input.commentId ?? null,
      pageId: input.pageId ?? null,
      pageCommentId: input.pageCommentId ?? null,
      payload: input.payload ?? null,
      emailPending: emailEnabled,
      createdAt: now(),
    })
    .returning({ id: notifications.id });
  if (!created || !emailEnabled || (settings?.digest ?? "off") === "daily") return;

  const [row] = await details(allOf(eq(notifications.id, created.id), eq(notifications.workspaceId, input.workspaceId)));
  if (!row) return;
  const message = notificationEmail(messageFor(row));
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
      const [recipient] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
      if (!recipient) continue;
      const [settings] = await db
        .select({ digest: userSettings.emailDigest })
        .from(userSettings)
        .where(eq(userSettings.userId, userId))
        .limit(1);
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
      const ready = await details(allOf(inArray(notifications.id, ids), eq(notifications.workspaceId, rows[0]?.workspaceId ?? "")));
      const messages = ready.map(messageFor);
      const slug = ready[0]?.workspaceSlug;
      if ((settings?.digest ?? "off") === "daily") {
        const first = messages[0];
        if (first) {
          const summary = messages.map((m) => `- ${m.actorName}: ${m.issueKey ?? m.pageTitle ?? "update"} (${m.href})`).join("\n");
          await sendNotificationEmail(recipient.email, {
            ...first,
            excerpt: summary,
            issueKey: null,
            issueTitle: null,
            pageTitle: null,
            href: slug ? `/w/${slug}/notifications` : "/notifications",
          });
        }
      } else {
        for (const message of messages) await sendNotificationEmail(recipient.email, message);
      }
      await db.update(notifications).set({ emailedAt: now(), emailPending: false }).where(inArray(notifications.id, ids));
      handled += ids.length;
    } catch (error) {
      logger.error({ err: error, userId }, "notification email batch failed");
    }
  }
  return handled;
}
