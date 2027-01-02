import { and, eq, gt, gte, inArray, isNull, lte, ne, or } from "drizzle-orm";
import { db } from "@/db/index";
import { userSettings, users } from "@/db/schema/identity";
import { meetingAttendees, meetings as meetingsTable } from "@/db/schema/meetings";
import { places } from "@/db/schema/places";
import { projects as P } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { tickets as I } from "@/db/schema/tickets";
import { statuses as ST, workspaces as W } from "@/db/schema/workspaces";
import { newToken, sha256Hex } from "@/lib/auth/crypto";
import { env } from "@/lib/env";
import { stepDate } from "@/lib/meetings/recurrence";
import { type Ctx, can } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { now } from "@/lib/time";
import { formatTicketKey } from "@/lib/utils";
import { addDaysISO, type CalendarEvent, renderICalendar } from "./ical";

/**
 * Personal iCalendar feeds (D7): one opaque token per user (stored hashed on
 * `user_settings`, shown once at rotation) guards a public feed URL that
 * lists the user's due tickets and sprint boundaries. Visibility always goes
 * through the token owner's own context, so restricted projects stay hidden
 * from everyone but their members.
 */

/** How far the feed reaches around today, for every kind of entry. */
const FEED_PAST_DAYS = 30;
const FEED_AHEAD_MONTHS = 12;

const appBase = () => env.APP_URL.replace(/\/$/, "");

/** Mints a fresh feed token (any previous one stops working) and returns the plaintext once. */
export async function rotateFeedToken(ctx: Ctx): Promise<string> {
  const token = newToken();
  const feedTokenHash = sha256Hex(token);
  const feedTokenExpiresAt = new Date(now().getTime() + 90 * 86_400_000);
  await db
    .insert(userSettings)
    .values({ userId: ctx.userId, feedTokenHash, feedTokenExpiresAt })
    .onConflictDoUpdate({ target: userSettings.userId, set: { feedTokenHash, feedTokenExpiresAt } });
  return token;
}

export async function hasFeedToken(ctx: Ctx): Promise<boolean> {
  const [row] = await db
    .select({ feedTokenHash: userSettings.feedTokenHash })
    .from(userSettings)
    .where(eq(userSettings.userId, ctx.userId))
    .limit(1);
  return Boolean(row?.feedTokenHash);
}

/** Resolves a feed token to its owner; deactivated accounts lose their feed. */
export async function resolveFeedUserId(token: string): Promise<string | null> {
  if (!token) return null;
  const [row] = await db
    .select({ userId: userSettings.userId })
    .from(userSettings)
    .innerJoin(users, eq(users.id, userSettings.userId))
    .where(
      and(
        eq(userSettings.feedTokenHash, sha256Hex(token)),
        isNull(users.deactivatedAt),
        or(isNull(userSettings.feedTokenExpiresAt), gt(userSettings.feedTokenExpiresAt, now())),
      ),
    )
    .limit(1);
  return row?.userId ?? null;
}

export async function buildFeedEvents(ctx: Ctx, todayISO: string): Promise<CalendarEvent[]> {
  const events: CalendarEvent[] = [];
  const workspaceIds = [...ctx.memberships.keys()];
  if (workspaceIds.length === 0) return events;
  const from = addDaysISO(todayISO, -FEED_PAST_DAYS);
  const to = stepDate(todayISO, "monthly", FEED_AHEAD_MONTHS);
  const inWindow = (date: string) => date >= from && date <= to;
  const visible = (workspaceId: string, projectId: string) => can(ctx, "ticket:view", { workspaceId, projectId });

  const ticketRows = await db
    .select({
      id: I.id,
      projectId: I.projectId,
      workspaceId: P.workspaceId,
      projectKey: P.key,
      number: I.number,
      title: I.title,
      dueDate: I.dueDate,
      workspaceSlug: W.slug,
      statusName: ST.name,
    })
    .from(I)
    .innerJoin(P, eq(P.id, I.projectId))
    .innerJoin(W, eq(W.id, P.workspaceId))
    .innerJoin(ST, eq(ST.id, I.statusId))
    .where(
      and(
        inArray(P.workspaceId, workspaceIds),
        isNull(I.deletedAt),
        ne(ST.category, "done"),
        or(eq(I.assigneeId, ctx.userId), eq(I.reporterId, ctx.userId)),
        gte(I.dueDate, from),
        lte(I.dueDate, to),
      ),
    );
  for (const row of ticketRows) {
    if (!row.dueDate || !visible(row.workspaceId, row.projectId)) continue;
    const key = formatTicketKey(row.projectKey, row.number);
    events.push({
      uid: `ticket-${row.id}@agile`,
      summary: `${key}: ${row.title}`,
      description: row.statusName,
      url: `${appBase()}/w/${row.workspaceSlug}/tickets/${key}`,
      startDate: row.dueDate,
    });
  }

  const sprintRows = await db
    .select({
      id: S.id,
      projectId: S.projectId,
      workspaceId: P.workspaceId,
      projectKey: P.key,
      name: S.name,
      goal: S.goal,
      startDate: S.startDate,
      endDate: S.endDate,
    })
    .from(S)
    .innerJoin(P, eq(P.id, S.projectId))
    .where(
      and(
        inArray(P.workspaceId, workspaceIds),
        inArray(S.state, ["planned", "active"]),
        or(
          and(gte(S.startDate, from), lte(S.startDate, to)),
          and(gte(S.endDate, from), lte(S.endDate, to)),
        ),
      ),
    );
  for (const row of sprintRows) {
    if (!visible(row.workspaceId, row.projectId)) continue;
    const description = row.goal ?? undefined;
    if (row.startDate && inWindow(row.startDate)) {
      events.push({ uid: `sprint-start-${row.id}@agile`, summary: `${row.name} starts`, description, startDate: row.startDate });
    }
    if (row.endDate && inWindow(row.endDate)) {
      events.push({ uid: `sprint-end-${row.id}@agile`, summary: `${row.name} ends`, description, startDate: row.endDate });
    }
  }

  // Meetings the user attends (idea B): timed meetings carry instants, all-day ones dates.
  // Meetings are workspace-level: scope by the meeting's own workspace, not through its optional project tag.
  // Each occurrence of a repeating meeting is its own row, listed as its own event rather than through an
  // RRULE: its UID follows the row, so a moved one updates in place and a cancelled (archived) one drops out.
  const meetingRows = await db
    .select({
      id: meetingsTable.id,
      workspaceId: meetingsTable.workspaceId,
      title: meetingsTable.title,
      meetingDate: meetingsTable.meetingDate,
      startsAt: meetingsTable.startsAt,
      durationMinutes: meetingsTable.durationMinutes,
      location: meetingsTable.location,
      placeName: places.name,
      createdAt: meetingsTable.createdAt,
      updatedAt: meetingsTable.updatedAt,
      workspaceSlug: W.slug,
    })
    .from(meetingsTable)
    .innerJoin(W, eq(W.id, meetingsTable.workspaceId))
    .leftJoin(places, eq(places.id, meetingsTable.placeId))
    .innerJoin(meetingAttendees, eq(meetingAttendees.meetingId, meetingsTable.id))
    .where(
      and(
        inArray(meetingsTable.workspaceId, workspaceIds),
        eq(meetingAttendees.userId, ctx.userId),
        isNull(meetingsTable.archivedAt),
        gte(meetingsTable.meetingDate, from),
        lte(meetingsTable.meetingDate, to),
      ),
    );
  for (const row of meetingRows) {
    if (!can(ctx, "meeting:view", { workspaceId: row.workspaceId })) continue;
    const endsAt = row.startsAt ? new Date(row.startsAt.getTime() + (row.durationMinutes ?? 60) * 60_000).toISOString() : null;
    events.push({
      uid: `meeting-${row.id}@agile`,
      summary: row.title,
      description: row.placeName ?? row.location ?? undefined,
      url: `${appBase()}/w/${row.workspaceSlug}/meetings/${row.id}`,
      startDate: row.meetingDate,
      startsAt: row.startsAt?.toISOString() ?? null,
      endsAt,
      revision: { createdAt: row.createdAt, updatedAt: row.updatedAt },
    });
  }

  return events.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.uid.localeCompare(b.uid));
}

/** The full `.ics` document for a feed-token owner. */
export async function getFeedCalendar(userId: string): Promise<string> {
  const ctx = await loadCtxForUser(userId);
  const todayISO = now().toISOString().slice(0, 10);
  return renderICalendar(await buildFeedEvents(ctx, todayISO));
}
