import { and, asc, eq, gte, inArray, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { meetingAttendees, meetings } from "@/db/schema/meetings";
import { workPlanItems, workSessions } from "@/db/schema/my-day";
import { workspaces } from "@/db/schema/workspaces";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { calendarDaySchema } from "./schemas";
import { timeZoneFor, todayIn } from "./shared";
import { loadPlanSources, sourceKey } from "./sources";
import { coveredSeconds, zonedDayEnd, zonedDayStart } from "./time";
import type { PlanItemView, WorkPlanSourceType } from "./types";

/** One drawn block on a person's 24-hour line. */
export type TeamBlock = {
  id: string;
  kind: WorkPlanSourceType;
  label: string;
  href: string | null;
  /** Minutes from local midnight in the viewer's timezone. */
  startMinute: number;
  endMinute: number;
  running: boolean;
  /** A meeting that has not started yet. */
  upcoming: boolean;
};

export type TeamRow = {
  userId: string;
  name: string;
  title: string | null;
  /** Clock time covered by the day's blocks (overlaps counted once). */
  seconds: number;
  running: number;
  blocks: TeamBlock[];
  /** The person's visible plan for the day, running items first. */
  plan: PlanItemView[];
};

export type TeamDay = {
  day: string;
  timeZone: string;
  rows: TeamRow[];
};

/**
 * The team view's day: everyone in the workspace who uses My day (has ever
 * planned an item), with their visible blocks on a 24-hour line, their day's
 * covered time and their visible plan. Hidden items are left out for every
 * viewer, their owner included, exactly like the team list.
 */
export async function teamDay(ctx: Ctx, workspaceId: string, input: { day?: string; timeZone?: string } = {}): Promise<TeamDay> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const timeZone = await timeZoneFor(ctx, input.timeZone);
  const day = calendarDaySchema.parse(input.day ?? todayIn(timeZone));
  const dayStart = zonedDayStart(day, timeZone);
  const dayEnd = zonedDayEnd(day, timeZone);
  const minuteOf = (instant: Date) => Math.round((instant.getTime() - dayStart.getTime()) / 60_000);

  // "Uses My day": has at least one plan item in this workspace.
  const people = await db
    .selectDistinct({ userId: workPlanItems.userId, name: users.name, title: users.jobTitle })
    .from(workPlanItems)
    .innerJoin(users, eq(users.id, workPlanItems.userId))
    .where(eq(workPlanItems.workspaceId, workspaceId))
    .orderBy(asc(users.name));

  const items = await db
    .select({
      id: workPlanItems.id,
      userId: workPlanItems.userId,
      sourceType: workPlanItems.sourceType,
      sourceId: workPlanItems.sourceId,
      status: workPlanItems.status,
      note: workPlanItems.note,
      rank: workPlanItems.rank,
      day: workPlanItems.day,
    })
    .from(workPlanItems)
    .where(and(eq(workPlanItems.workspaceId, workspaceId), eq(workPlanItems.day, day), eq(workPlanItems.hiddenFromOthers, false)))
    .orderBy(asc(workPlanItems.rank));

  const itemIds = items.map((item) => item.id);
  const sessions = itemIds.length
    ? await db
        .select({
          id: workSessions.id,
          userId: workSessions.userId,
          planItemId: workSessions.planItemId,
          startedAt: workSessions.startedAt,
          endedAt: workSessions.endedAt,
        })
        .from(workSessions)
        .where(
          and(
            inArray(workSessions.planItemId, itemIds),
            lt(workSessions.startedAt, dayEnd),
            or(isNull(workSessions.endedAt), gte(workSessions.endedAt, dayStart)),
          ),
        )
        .orderBy(asc(workSessions.startedAt))
    : [];

  const sources = await loadPlanSources(ctx, workspaceId, items);

  const meetingRows = await db
    .select({
      id: meetings.id,
      userId: meetingAttendees.userId,
      title: meetings.title,
      startsAt: meetings.startsAt,
      durationMinutes: meetings.durationMinutes,
      slug: workspaces.slug,
    })
    .from(meetings)
    .innerJoin(meetingAttendees, eq(meetingAttendees.meetingId, meetings.id))
    .innerJoin(workspaces, eq(workspaces.id, meetings.workspaceId))
    .where(and(eq(meetings.workspaceId, workspaceId), eq(meetings.meetingDate, day), isNull(meetings.archivedAt)));

  const current = now();
  return {
    day,
    timeZone,
    rows: people.map((person) => {
      const personItems = items.filter((item) => item.userId === person.userId);
      const personSessions = sessions.filter((session) => session.userId === person.userId);
      const intervals: { start: Date; end: Date }[] = [];

      const sessionBlocks: TeamBlock[] = personSessions.map((session) => {
        const start = new Date(Math.max(session.startedAt.getTime(), dayStart.getTime()));
        const rawEnd = session.endedAt ?? current;
        const end = new Date(Math.min(rawEnd.getTime(), dayEnd.getTime()));
        intervals.push({ start, end });
        const item = personItems.find((entry) => entry.id === session.planItemId);
        const source = item ? sources.get(sourceKey(item.sourceType, item.sourceId)) : undefined;
        return {
          id: session.id,
          kind: item?.sourceType ?? "issue",
          label: source?.target ?? "",
          href: source?.href ?? null,
          startMinute: Math.max(0, minuteOf(start)),
          endMinute: Math.min(1440, minuteOf(end)),
          running: session.endedAt === null,
          upcoming: false,
        };
      });

      const meetingBlocks: TeamBlock[] = meetingRows
        .filter((meeting) => meeting.userId === person.userId && meeting.startsAt && meeting.durationMinutes)
        .map((meeting) => {
          const start = meeting.startsAt as Date;
          const end = new Date(start.getTime() + (meeting.durationMinutes ?? 0) * 60_000);
          const clippedStart = new Date(Math.max(start.getTime(), dayStart.getTime()));
          const clippedEnd = new Date(Math.min(end.getTime(), dayEnd.getTime()));
          if (clippedEnd > clippedStart) intervals.push({ start: clippedStart, end: clippedEnd });
          return {
            id: `meeting:${meeting.id}`,
            kind: "meeting" as const,
            label: meeting.title,
            href: `/w/${meeting.slug}/meetings/${meeting.id}`,
            startMinute: Math.max(0, minuteOf(clippedStart)),
            endMinute: Math.min(1440, minuteOf(clippedEnd)),
            running: false,
            upcoming: start > current,
          };
        });

      const blocks = [...sessionBlocks, ...meetingBlocks].sort((a, b) => a.startMinute - b.startMinute);
      const plan: PlanItemView[] = personItems.map((item) => {
        const itemSessions = personSessions.filter((session) => session.planItemId === item.id);
        return {
          id: item.id,
          day: item.day,
          sourceType: item.sourceType,
          sourceId: item.sourceId,
          source: sources.get(sourceKey(item.sourceType, item.sourceId)) ?? null,
          status: item.status,
          note: item.note,
          hidden: false,
          rank: item.rank,
          sessions: itemSessions.map((session) => {
            const seconds = Math.max(0, Math.round(((session.endedAt ?? current).getTime() - session.startedAt.getTime()) / 1000));
            return {
              id: session.id,
              startedAt: session.startedAt.toISOString(),
              endedAt: session.endedAt?.toISOString() ?? null,
              seconds,
              flagged: seconds >= 12 * 60 * 60,
            };
          }),
          carried: false,
          rolledOver: false,
          seconds: itemSessions.reduce((sum, session) => {
            const start = Math.max(session.startedAt.getTime(), dayStart.getTime());
            const end = Math.min((session.endedAt ?? current).getTime(), dayEnd.getTime());
            return sum + Math.max(0, Math.round((end - start) / 1000));
          }, 0),
        };
      });
      // Running items first, then the rest of the plan in rank order.
      plan.sort((a, b) => Number(b.sessions.some((session) => !session.endedAt)) - Number(a.sessions.some((session) => !session.endedAt)));

      return {
        userId: person.userId,
        name: person.name,
        title: person.title ?? null,
        seconds: coveredSeconds(intervals),
        running: sessionBlocks.filter((block) => block.running).length,
        blocks,
        plan,
      };
    }),
  };
}
