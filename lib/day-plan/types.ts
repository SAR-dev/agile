import type { workPlanSource, workPlanStatus } from "@/db/schema/enums";

export type WorkPlanSourceType = (typeof workPlanSource.enumValues)[number];
export type WorkPlanStatus = (typeof workPlanStatus.enumValues)[number];

/** A source resolved to what people see: linked text and a link, or nothing when it is gone or out of reach. */
export type PlanSourceRef = {
  id: string;
  /** `KEY-1 · Title`, a page title, a meeting title. */
  target: string;
  href: string;
  /** Comment author, for comment sources. */
  author?: string;
};

/**
 * One work session as shown. `startedAt`/`endedAt` are rounded outward to
 * half hours on the viewer's clock (start down, end up); the stored times
 * stay exact. No duration is ever reported.
 */
export type SessionView = {
  id: string;
  startedAt: string;
  endedAt: string | null;
  /** The stored time hit the 12-hour cap: probably forgotten, worth editing.
   *  Running sessions are flagged the same way once they pass it. */
  flagged: boolean;
};

/** A blocker change: only the fields present are saved. `blocked: false` clears the reason. */
export type BlockerPatch = {
  blocked?: boolean;
  blockerReason?: string | null;
};

/** A planned-time change: only the fields present are saved. Both null clears the planned time. */
export type PlannedPatch = {
  plannedStartsAt?: Date | null;
  plannedEndedAt?: Date | null;
};

/** A session correction: only the fields present are saved; the other stored time stays exact. */
export type SessionEditPatch = {
  startedAt?: Date;
  endedAt?: Date | null;
};

export type PlanItemView = {
  id: string;
  day: string;
  sourceType: WorkPlanSourceType;
  sourceId: string;
  /** Null when the source was deleted or is no longer readable by the viewer. */
  source: PlanSourceRef | null;
  status: WorkPlanStatus;
  note: string | null;
  /** Planned start as a real instant (ISO), or null when no planned time is set. */
  plannedStartsAt: string | null;
  plannedEndedAt: string | null;
  /** The text itself for plain-text items; null for linked sources. */
  plainText: string | null;
  /** Team-visible blocker flag (unlike the private note). */
  blocked: boolean;
  blockerReason: string | null;
  hidden: boolean;
  rank: string;
  sessions: SessionView[];
  /** Planned for another day; listed here because it was worked on during this one. */
  carried: boolean;
  /** The same source was left unfinished on the day before. */
  rolledOver: boolean;
};

export type MeetingView = {
  id: string;
  title: string;
  /** Rounded outward to half hours like session times; all-day meetings have none. */
  startsAt: string;
  endsAt: string | null;
  /** All-day or zero-length meetings count as no time. */
  allDay: boolean;
  /** True once the meeting's (exact) end time has passed. */
  done: boolean;
  /** Hidden from others by the person (they never receive hidden meetings). */
  hidden: boolean;
  href: string;
};

/** One person's own day. Reads are always the caller's own; there are no totals. */
export type DayView = {
  day: string;
  userId: string;
  timeZone: string;
  items: PlanItemView[];
  meetings: MeetingView[];
};

export type DailyReport = DayView & {
  /** That day's unfinished items from the last day that had a plan, ready to carry over. */
  carryover: { id: string; sourceType: WorkPlanSourceType; sourceId: string; source: PlanSourceRef | null }[];
  /** The last day before this one that had a plan (for example Friday before Monday), or null when there is none. */
  carryoverFrom: string | null;
};

/** One worked-on source in a range day; carries no time and no note. */
export type RangeItemReport = {
  sourceType: WorkPlanSourceType;
  sourceId: string;
  source: PlanSourceRef | null;
};

export type RangeDayReport = {
  day: string;
  items: RangeItemReport[];
};

/** The caller's own history over a range: items worked on, grouped by day. Days without work are omitted. */
export type RangeReport = {
  from: string;
  to: string;
  userId: string;
  timeZone: string;
  days: RangeDayReport[];
};
