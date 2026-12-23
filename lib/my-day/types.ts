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

export type SessionView = {
  id: string;
  startedAt: string;
  endedAt: string | null;
  /** Whole seconds; a forgotten timer is stored capped (see MAX_SESSION_SECONDS). */
  seconds: number;
  /** The stored time hit the cap: probably forgotten, worth editing.
   *  Running sessions are flagged the same way once they pass it. */
  flagged: boolean;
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
  hidden: boolean;
  rank: string;
  sessions: SessionView[];
  /** Seconds on this item within the viewed day (sessions are split at midnight). */
  seconds: number;
  /** Planned for another day; listed here because it was worked on during this one. */
  carried: boolean;
  /** The same source was left unfinished on the day before. */
  rolledOver: boolean;
};

export type MeetingView = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string | null;
  /** All-day or zero-length meetings count as no time. */
  allDay: boolean;
  seconds: number;
  /** True once the meeting's end time has passed. */
  done: boolean;
  /** Hidden from others by the person (they never receive hidden meetings). */
  hidden: boolean;
  href: string;
};

export type DayTotals = {
  /** Sum of item time in the day (overlaps counted per item). */
  itemSeconds: number;
  meetingSeconds: number;
  /** Wall-clock time covered by all sessions: overlaps counted once. */
  spanSeconds: number;
};

export type DayView = {
  day: string;
  userId: string;
  timeZone: string;
  items: PlanItemView[];
  meetings: MeetingView[];
  totals: DayTotals;
};

export type DailyReport = DayView & {
  /** Yesterday's items that were never finished, ready to carry over. */
  carryover: { id: string; sourceType: WorkPlanSourceType; sourceId: string; source: PlanSourceRef | null }[];
};

export type RangePersonReport = {
  userId: string;
  name: string;
  itemSeconds: number;
  meetingSeconds: number;
  spanSeconds: number;
};

export type RangeItemReport = {
  sourceType: WorkPlanSourceType;
  sourceId: string;
  source: PlanSourceRef | null;
  seconds: number;
};

export type RangeReport = {
  from: string;
  to: string;
  userId: string;
  timeZone: string;
  person: RangePersonReport;
  items: RangeItemReport[];
};
