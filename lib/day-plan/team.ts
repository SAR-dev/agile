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
  /** Drawn from the owner's planned time, styled unlike started work. */
  planned: boolean;
  /** The item carried a team-visible blocker for this day. */
  blocked: boolean;
};

/** Where an item sits in the team list for the viewed day. */
export type TeamPhase = "now" | "next" | "unfinished" | "done";

/**
 * One visible plan item in the team view: only what coordination needs.
 * Deliberately carries no note and no sessions, so another member's private
 * details never reach this browser. A planned time is the one exception: it
 * exists to be shared, as a real instant in the viewer's timezone.
 */
export type TeamPlanItem = {
  id: string;
  /** Empty when the source is gone or the viewer cannot access it. */
  label: string;
  href: string | null;
  running: boolean;
  plannedStartsAt: string | null;
  plannedEndedAt: string | null;
  phase: TeamPhase;
  /** Team-visible blocker (the one item detail beyond the label that is shared on purpose). */
  blocked: boolean;
  blockerReason: string | null;
  /** A meeting the person is invited to, not a plan item. */
  meeting: boolean;
  allDay: boolean;
};

export type TeamRow = {
  userId: string;
  name: string;
  title: string | null;
  running: number;
  blocks: TeamBlock[];
  /** The person's visible plan for the day: now, then next (planned soonest first), then done. */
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

const PHASE_ORDER: Record<TeamPhase, number> = { now: 0, next: 1, unfinished: 2, done: 3 };

function toRow(
  person: { userId: string; name: string; title: string | null },
  data: PersonDay,
  input: { day: string; timeZone: string },
): TeamRow {
  const dayStart = zonedDayStart(input.day, input.timeZone);
  const dayEnd = zonedDayEnd(input.day, input.timeZone);
  const current = now();
  // Only today has a "now": a past day is finished or not, a future one is still ahead.
  const today = todayIn(input.timeZone);
  const phaseOf = (item: PersonDay["items"][number]): TeamPhase => {
    if (input.day !== today) {
      if (item.status === "done") return "done";
      return input.day < today ? "unfinished" : "next";
    }
    if (item.sessions.some((session) => !session.endedAt)) return "now";
    const start = item.plannedStartsAt ? new Date(item.plannedStartsAt) : null;
    const end = item.plannedEndedAt ? new Date(item.plannedEndedAt) : null;
    if (start && end && start <= current && current < end) return "now";
    if (item.status === "done") return "done";
    if (end && end <= current) return "done";
    return "next";
  };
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
      href: item?.source?.href || null,
      startMinute: minuteOf(session.start),
      endMinute: minuteOf(session.end),
      running: session.running,
      upcoming: false,
      planned: false,
      blocked: item?.blocked ?? false,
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
        planned: false,
        blocked: false,
      },
    ];
  });
  const plannedBlocks = data.items.flatMap((item): TeamBlock[] => {
    if (!item.plannedStartsAt || !item.plannedEndedAt) return [];
    const start = new Date(item.plannedStartsAt);
    const end = new Date(item.plannedEndedAt);
    if (start >= dayEnd || end <= dayStart) return [];
    return [
      {
        id: `planned:${item.id}`,
        kind: item.sourceType,
        label: item.source?.target ?? "",
        href: item.source?.href ?? null,
        startMinute: minuteOf(start),
        endMinute: minuteOf(end),
        running: false,
        upcoming: start > current,
        planned: true,
        blocked: item.blocked,
      },
    ];
  });

  const plan: TeamPlanItem[] = data.items.map((item) => ({
    id: item.id,
    label: item.source?.target ?? "",
    href: item.source?.href || null,
    running: item.sessions.some((session) => !session.endedAt),
    plannedStartsAt: item.plannedStartsAt,
    plannedEndedAt: item.plannedEndedAt,
    phase: phaseOf(item),
    blocked: item.blocked,
    blockerReason: item.blockerReason,
    meeting: false,
    allDay: false,
  }));
  // Meetings make someone busy too. One with tracked time is already listed as an item.
  const listed = new Set(data.items.filter((item) => item.sourceType === "meeting").map((item) => item.sourceId));
  const meetingPhase = (meeting: PersonDay["meetings"][number]): TeamPhase => {
    if (meeting.done) return "done";
    if (input.day !== today) return input.day < today ? "done" : "next";
    return meeting.allDay || new Date(meeting.startsAt) <= current ? "now" : "next";
  };
  for (const meeting of data.meetings) {
    if (listed.has(meeting.id)) continue;
    plan.push({
      id: `meeting:${meeting.id}`,
      label: meeting.title,
      href: meeting.href,
      running: false,
      plannedStartsAt: meeting.allDay ? null : meeting.startsAt,
      plannedEndedAt: meeting.endsAt,
      phase: meetingPhase(meeting),
      blocked: false,
      blockerReason: null,
      meeting: true,
      allDay: meeting.allDay,
    });
  }
  return {
    userId: person.userId,
    name: person.name,
    title: person.title,
    running: sessionBlocks.filter((block) => block.running).length,
    blocks: [...sessionBlocks, ...meetingBlocks, ...plannedBlocks].sort((a, b) => a.startMinute - b.startMinute),
    // Now, then next (soonest planned first, untimed last), then done; the sort is stable within each group.
    plan: plan.sort((a, b) => {
      const byPhase = PHASE_ORDER[a.phase] - PHASE_ORDER[b.phase];
      if (byPhase !== 0) return byPhase;
      if (a.plannedStartsAt === null || b.plannedStartsAt === null)
        return a.plannedStartsAt === b.plannedStartsAt ? 0 : a.plannedStartsAt === null ? 1 : -1;
      return a.plannedStartsAt.localeCompare(b.plannedStartsAt);
    }),
  };
}

/**
 * The team view's day: every current member who uses Day plan (has ever planned an
 * item), the viewer first. Hidden items and meetings are left out for every
 * viewer, their owner included; everything else follows the day view (`day.ts`).
 */
export async function teamDay(ctx: Ctx, workspaceId: string, input: { day?: string; timeZone?: string } = {}): Promise<TeamDay> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const timeZone = await timeZoneFor(ctx, timeZoneSchema.parse(input.timeZone));
  const day = calendarDaySchema.parse(input.day ?? todayIn(timeZone));

  const people = await peopleUsingDayPlan(workspaceId);

  const days = await loadDays(ctx, workspaceId, { day, timeZone, userIds: people.map((person) => person.userId), ownHidden: false });
  const rows = people.map((person) =>
    toRow(person, days.get(person.userId) ?? { items: [], meetings: [], sessions: [] }, { day, timeZone }),
  );
  const mine = rows.find((row) => row.userId === ctx.userId);
  return {
    day,
    timeZone,
    rows: mine ? [mine, ...rows.filter((row) => row !== mine)] : rows,
  };
}
