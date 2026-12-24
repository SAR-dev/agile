import { DAY_MS, dayOffset, isoDayMs, msToIso, spanDates } from "@/components/projects/gantt/gantt-model";
import type { StatusCategory } from "@/components/ui/lozenge";

/** The ticket fields the read-only project timeline needs. */
export type TimelineTicketInput = {
  id: string;
  key: string;
  title: string;
  category: StatusCategory;
  statusName: string;
  startDate: string | null;
  dueDate: string | null;
};

export type TimelineRow = {
  id: string;
  key: string;
  title: string;
  category: StatusCategory;
  statusName: string;
  startIso: string;
  endIso: string;
  /** Day offsets from the anchor; `end >= start` even when the due date precedes the start date. */
  start: number;
  end: number;
  /** Due date already passed while the ticket is not done. */
  overdue: boolean;
};

export type BuiltTimeline = {
  rows: TimelineRow[];
  anchorIso: string;
  rangeDays: number;
  todayOffset: number;
};

/** Same padding rules as `buildGanttRows`, so the two timelines read alike. */
const MIN_RANGE_DAYS = 90;
const PAD_BEFORE_DAYS = 7;
const PAD_AFTER_DAYS = 14;

/**
 * Turns dated tickets into timeline rows on a shared day axis. The axis always includes today,
 * so the today marker stays meaningful for projects that sit entirely in the past or future.
 * Tickets with no usable date are skipped; a lone date is a one-day span, and a due date before
 * the start date is drawn as the span between the two.
 */
export function buildTicketTimeline(tickets: TimelineTicketInput[], todayIso: string): BuiltTimeline {
  type Dated = { ticket: TimelineTicketInput; startIso: string; endIso: string; startMs: number; endMs: number };
  const dated: Dated[] = [];
  for (const ticket of tickets) {
    const span = spanDates(ticket.startDate, ticket.dueDate);
    const a = span ? isoDayMs(span.startIso) : null;
    const b = span ? isoDayMs(span.endIso) : null;
    if (!span || a === null || b === null) continue;
    const startMs = Math.min(a, b);
    const endMs = Math.max(a, b);
    dated.push({ ticket, startMs, endMs, startIso: msToIso(startMs), endIso: msToIso(endMs) });
  }

  const todayMs = isoDayMs(todayIso) ?? 0;
  const anchorMs = Math.min(todayMs, ...dated.map((entry) => entry.startMs)) - PAD_BEFORE_DAYS * DAY_MS;
  const lastMs = Math.max(todayMs, ...dated.map((entry) => entry.endMs));
  const rangeDays = Math.max(MIN_RANGE_DAYS, Math.round((lastMs - anchorMs) / DAY_MS) + PAD_AFTER_DAYS);

  const rows = dated
    .map(
      ({ ticket, startIso, endIso }): TimelineRow => ({
        id: ticket.id,
        key: ticket.key,
        title: ticket.title,
        category: ticket.category,
        statusName: ticket.statusName,
        startIso,
        endIso,
        start: dayOffset(startIso, anchorMs),
        end: dayOffset(endIso, anchorMs),
        overdue: Boolean(ticket.dueDate && ticket.dueDate < todayIso && ticket.category !== "done"),
      }),
    )
    .sort((a, b) => a.start - b.start || a.end - b.end || a.key.localeCompare(b.key, "en", { numeric: true }));

  return { rows, anchorIso: msToIso(anchorMs), rangeDays, todayOffset: dayOffset(todayIso, anchorMs) };
}
