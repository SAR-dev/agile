import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { workPlanItems } from "@/db/schema/day-plan";
import { users } from "@/db/schema/identity";
import { memberships } from "@/db/schema/workspaces";
import { zonedParts } from "@/lib/calendar/zoned";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { loadDays, type PersonDay } from "./day";
import { calendarDaySchema, timeZoneSchema } from "./schemas";
import { timeZoneFor, todayIn } from "./shared";
import { zonedDayEnd, zonedDayStart } from "./time";
import type { WorkPlanSourceType } from "./types";

/** One drawn block on a person's 24-hour line. */
export type TeamBlock = {
  id: string;
  kind: WorkPlanSourceType;
  /** Empty when the source is gone. */
  label: string;
  href: string | null;
  /** Wall-clock minutes of the day in the viewer's timezone. */
  startMinute: number;
  endMinute: number;
  running: boolean;
  /** A meeting that has not started yet. */
  upcoming: boolean;
};

/**
 * One visible plan item in the team view: only what coordination needs.
 * Deliberately carries no note, no sessions and no exact times, so another
 * member's private details never reach this browser.
 */
export type TeamPlanItem = {
  id: string;
  /** Empty when the source is gone or the viewer cannot access it. */
  label: string;
  href: string | null;
  running: boolean;
};

export type TeamRow = {
  userId: string;
  name: string;
  title: string | null;
  running: number;
  blocks: TeamBlock[];
  /** The person's visible plan for the day, running items first. */
  plan: TeamPlanItem[];
};

/**
 * The people a workspace shares Day plan with: members who have planned at
 * least one item, by name, with their title.
 */
export async function peopleUsingDayPlan(workspaceId: string): Promise<{ userId: string; name: string; title: string | null }[]> {
  return db
    .selectDistinct({ userId: workPlanItems.userId, name: users.name, title: users.jobTitle })
    .from(workPlanItems)
    .innerJoin(users, eq(users.id, workPlanItems.userId))
    .innerJoin(memberships, and(eq(memberships.userId, workPlanItems.userId), eq(memberships.workspaceId, workPlanItems.workspaceId)))
    .where(and(eq(workPlanItems.workspaceId, workspaceId), isNull(users.deactivatedAt)))
    .orderBy(asc(users.name));
}

export type TeamDay = {
  day: string;
  timeZone: string;
  rows: TeamRow[];
};

function toRow(
  person: { userId: string; name: string; title: string | null },
  data: PersonDay,
  input: { day: string; timeZone: string },
): TeamRow {
  const dayStart = zonedDayStart(input.day, input.timeZone);
  const dayEnd = zonedDayEnd(input.day, input.timeZone);
  const current = now();
  // Wall clock, not elapsed time: a daylight-saving day still lines up with the hour axis.
  // Session and meeting instants arrive already rounded outward to half hours.
  const minuteOf = (instant: Date) => {
    if (instant <= dayStart) return 0;
    if (instant >= dayEnd) return 1440;
    return zonedParts(instant, input.timeZone).minute;
  };

  const sessionBlocks = data.sessions.map((session): TeamBlock => {
    const item = data.items.find((entry) => entry.id === session.itemId);
    return {
      id: session.id,
      kind: item?.sourceType ?? "ticket",
      label: item?.source?.target ?? "",
      href: item?.source?.href ?? null,
      startMinute: minuteOf(session.start),
      endMinute: minuteOf(session.end),
      running: session.running,
      upcoming: false,
    };
  });
  const meetingBlocks = data.meetings.flatMap((meeting): TeamBlock[] => {
    if (meeting.allDay || !meeting.endsAt) return [];
    const start = new Date(meeting.startsAt);
    const end = new Date(meeting.endsAt);
    return [
      {
        id: `meeting:${meeting.id}`,
        kind: "meeting",
        label: meeting.title,
        href: meeting.href,
        startMinute: minuteOf(start),
        endMinute: minuteOf(end),
        running: false,
        upcoming: start > current,
      },
    ];
  });

  const plan: TeamPlanItem[] = data.items.map((item) => ({
    id: item.id,
    label: item.source?.target ?? "",
    href: item.source?.href ?? null,
    running: item.sessions.some((session) => !session.endedAt),
  }));
  return {
    userId: person.userId,
    name: person.name,
    title: person.title,
    running: sessionBlocks.filter((block) => block.running).length,
    blocks: [...sessionBlocks, ...meetingBlocks].sort((a, b) => a.startMinute - b.startMinute),
    // Running items first, then the rest of the plan in rank order (the sort is stable).
    plan: plan.sort((a, b) => Number(b.running) - Number(a.running)),
  };
}

/**
 * The team view's day: every current member who uses Day plan (has ever planned an
 * item). Hidden items and meetings are left out for every viewer, their owner
 * included; everything else follows the day view (`day.ts`).
 */
export async function teamDay(ctx: Ctx, workspaceId: string, input: { day?: string; timeZone?: string } = {}): Promise<TeamDay> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const timeZone = await timeZoneFor(ctx, timeZoneSchema.parse(input.timeZone));
  const day = calendarDaySchema.parse(input.day ?? todayIn(timeZone));

  const people = await peopleUsingDayPlan(workspaceId);

  const days = await loadDays(ctx, workspaceId, { day, timeZone, userIds: people.map((person) => person.userId), ownHidden: false });
  return {
    day,
    timeZone,
    rows: people.map((person) => toRow(person, days.get(person.userId) ?? { items: [], meetings: [], sessions: [] }, { day, timeZone })),
  };
}
