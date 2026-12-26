/**
 * Pure scheduling model for the roadmap timeline. A span's `end` is the offset
 * of its last day, so a bar covers `end - start + 1` days. Dependencies allow a
 * successor to start on the day its predecessor ends (`start >= pred.end`).
 */

export const DAY_MS = 86_400_000;
export const ROW_H = 36;

/** `day` is used by the calendar timeline only; the roadmap offers `ROADMAP_ZOOMS`. */
export type Zoom = "day" | "week" | "month" | "quarter";
export const ROADMAP_ZOOMS: readonly Zoom[] = ["week", "month", "quarter"];
export type HeaderUnit = Zoom | "year";
export const PX_PER_DAY: Record<Zoom, number> = { day: 36, week: 16, month: 6, quarter: 2.5 };
/** The coarser unit shown in the upper header tier. */
export const UPPER_UNIT: Record<Zoom, HeaderUnit> = { day: "month", week: "month", month: "quarter", quarter: "year" };

export type Span = { start: number; end: number };

export type GanttTicketInput = {
  id: string;
  key: string;
  title: string;
  category: string;
  typeParentRule: string;
  parentId: string | null;
  startDate: string | null;
  dueDate: string | null;
  releaseId: string | null;
  updatedAt: string;
};

export type GanttReleaseInput = {
  id: string;
  name: string;
  state: string;
  startDate: string | null;
  releaseDate: string | null;
};

export type GanttSprintInput = {
  id: string;
  name: string;
  state: string;
  startDate: string | null;
  endDate: string | null;
};

export type GanttLinkInput = { sourceId: string; targetId: string };

export type GanttRow = Span & {
  id: string;
  kind: "epic" | "ticket";
  label: string;
  keyLabel: string;
  /** False when the row has nothing to draw; `start`/`end` are then meaningless. */
  dated: boolean;
  /** False when the server would not move this row (it lacks its own start or due date). */
  shiftable?: boolean;
  /** Ids of the rows above this one in the tree, outermost first. */
  ancestors: string[];
  childDone: number;
  childTotal: number;
  progress: number;
  /** Row ids that block this row (predecessors). */
  deps: string[];
  ticketKey?: string;
  /** Optimistic-locking marker the row was loaded with. */
  expectedUpdatedAt?: string;
};

export type LaneItem = Span & { id: string; name: string; state: string; lane: number; done?: number; total?: number };

export type Shift = { id: string; label: string; from: Span; to: Span };

export type BuiltGantt = {
  rows: GanttRow[];
  anchorIso: string;
  rangeDays: number;
  todayOffset: number;
  sprints: LaneItem[];
  releases: LaneItem[];
};

/** Parse an ISO `YYYY-MM-DD` date to UTC-midnight milliseconds (null when invalid). */
export function isoDayMs(iso: string | null): number | null {
  if (!iso) return null;
  const ms = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(ms) ? null : ms;
}

/** UTC-midnight milliseconds back to an ISO date. */
export function msToIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Add whole days to an ISO date. */
export function addDaysIso(iso: string, days: number): string {
  const ms = isoDayMs(iso);
  if (ms === null) return iso;
  return msToIso(ms + days * DAY_MS);
}

/** Day offset of `iso` from the anchor date. */
export function dayOffset(iso: string, anchorMs: number): number {
  const ms = isoDayMs(iso);
  return ms === null ? 0 : Math.round((ms - anchorMs) / DAY_MS);
}

/** ISO date at a day offset from the anchor. */
export function isoAtOffset(anchorMs: number, offset: number): string {
  return msToIso(anchorMs + offset * DAY_MS);
}

/** Calendar quarter (1–4) of a UTC date. */
export function quarterOf(date: Date): number {
  return Math.floor(date.getUTCMonth() / 3) + 1;
}

/** Format an ISO `YYYY-MM-DD` date in UTC; invalid or empty input yields an empty string. */
export function formatIsoDate(locale: string, iso: string): string {
  if (!iso) return "";
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(parsed);
}

/** The dated span of a start/due pair: a lone date becomes a one-day span ending on itself. */
export function spanDates(startDate: string | null, dueDate: string | null): { startIso: string; endIso: string } | null {
  const startIso = startDate ?? dueDate;
  const endIso = dueDate ?? startDate;
  if (!startIso || !endIso) return null;
  return { startIso, endIso };
}

/** Move a span by whole days, keeping its length; the start never goes before day 0. */
export function shiftSpan(span: Span, days: number): Span {
  const start = Math.max(0, span.start + days);
  return { start, end: start + (span.end - span.start) };
}

/** Drag one edge by whole days; a span always keeps at least one day and never starts before day 0. */
export function resizeSpan(span: Span, edge: "left" | "right", days: number): Span {
  if (edge === "left") return { start: Math.min(span.end, Math.max(0, span.start + days)), end: span.end };
  return { start: span.start, end: Math.max(span.start, span.end + days) };
}

/**
 * Place `id` at `span` and push every successor that would now start before its predecessor ends.
 * Only rows downstream of the moved row can shift (a violation elsewhere is not this move's
 * business), and the moved row stays where the user put it. Returns the resulting rows and, per
 * shifted row, its original and new span. Cycle-safe: passes are bounded by the row count.
 */
export function computeShifts(rows: GanttRow[], id: string, span: Span): { rows: GanttRow[]; shifts: Shift[] } {
  const next = rows.map((row) => (row.id === id ? { ...row, ...span, dated: true, shiftable: true } : { ...row, deps: [...row.deps] }));
  const byId = new Map(next.map((row) => [row.id, row]));
  const original = new Map(rows.map((row) => [row.id, { start: row.start, end: row.end }]));

  const downstream = new Set<string>();
  const queue = [id];
  for (let head = 0; head < queue.length; head += 1) {
    for (const row of next) {
      if (row.deps.includes(queue[head]) && !downstream.has(row.id) && row.id !== id) {
        downstream.add(row.id);
        queue.push(row.id);
      }
    }
  }

  const shifted = new Set<string>();
  for (let pass = 0; pass <= next.length; pass += 1) {
    let changed = false;
    for (const row of next) {
      if (!downstream.has(row.id) || row.shiftable === false) continue;
      for (const depId of row.deps) {
        // Like the server, only the moved row and movable rows downstream of it push.
        const pred = byId.get(depId);
        if (!pred || (depId !== id && !(downstream.has(depId) && pred.shiftable !== false))) continue;
        if (row.start >= pred.end) continue;
        const delta = pred.end - row.start;
        row.start += delta;
        row.end += delta;
        shifted.add(row.id);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const shifts: Shift[] = next
    .filter((row) => shifted.has(row.id))
    .map((row) => ({
      id: row.id,
      label: row.ticketKey ? `${row.ticketKey} ${row.label}` : row.label,
      from: original.get(row.id) as Span,
      to: { start: row.start, end: row.end },
    }));
  return { rows: next, shifts };
}

export type HeaderSegment = { offset: number; days: number; date: Date };

/** Split the visible range into header cells: Mondays, month, quarter or year starts. */
export function headerSegments(unit: HeaderUnit, anchorIso: string, rangeDays: number): HeaderSegment[] {
  const anchorMs = isoDayMs(anchorIso) ?? 0;
  const starts: number[] = [0];
  for (let offset = 1; offset < rangeDays; offset += 1) {
    const date = new Date(anchorMs + offset * DAY_MS);
    const firstOfMonth = date.getUTCDate() === 1;
    const isStart =
      unit === "day" ||
      (unit === "week"
        ? date.getUTCDay() === 1
        : unit === "month"
          ? firstOfMonth
          : firstOfMonth && date.getUTCMonth() % (unit === "quarter" ? 3 : 12) === 0);
    if (isStart) starts.push(offset);
  }
  return starts.map((offset, index) => ({
    offset,
    days: (starts[index + 1] ?? rangeDays) - offset,
    date: new Date(anchorMs + offset * DAY_MS),
  }));
}

/** Put overlapping items on separate lanes; `minDays` reserves room for short items' labels. */
export function packLanes<T extends Span>(items: T[], minDays: number): (T & { lane: number })[] {
  const laneEnds: number[] = [];
  return [...items]
    .sort((a, b) => a.start - b.start || a.end - b.end)
    .map((item) => {
      const free = laneEnds.findIndex((end) => end < item.start);
      const lane = free === -1 ? laneEnds.length : free;
      laneEnds[lane] = Math.max(item.end, item.start + minDays - 1);
      return { ...item, lane };
    });
}

const MIN_RANGE_DAYS = 180;
const LANE_LABEL_DAYS = 14;

/**
 * Build the timeline: a tree of epics, their tickets and subtasks (then work
 * outside any epic), plus sprint and release lanes. Undated tickets keep a row.
 * An epic without its own dates spans its dated descendants.
 */
export function buildGanttRows(input: {
  tickets: GanttTicketInput[];
  releases: GanttReleaseInput[];
  sprints: GanttSprintInput[];
  links: GanttLinkInput[];
  todayIso: string;
}): BuiltGantt {
  const { tickets, releases, sprints, links, todayIso } = input;
  const own = new Map<string, { startIso: string; endIso: string }>();
  for (const ticket of tickets) {
    const span = spanDates(ticket.startDate, ticket.dueDate);
    if (span) own.set(ticket.id, span);
  }

  const releaseSpans = releases.flatMap((release) => {
    const span = spanDates(release.startDate, release.releaseDate);
    return span ? [{ release, ...span }] : [];
  });
  const sprintSpans = sprints.flatMap((sprint) => {
    const span = spanDates(sprint.startDate, sprint.endDate);
    return span ? [{ sprint, ...span }] : [];
  });

  // Whole months around every dated item and today.
  const points = [todayIso, ...[...own.values(), ...releaseSpans, ...sprintSpans].flatMap((span) => [span.startIso, span.endIso])].map(
    (iso) => isoDayMs(iso) ?? 0,
  );
  const first = new Date(Math.min(...points) - 7 * DAY_MS);
  const anchorMs = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1);
  const last = new Date(Math.max(...points) + 14 * DAY_MS);
  const endMs = Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 1, 1);
  const rangeDays = Math.max(MIN_RANGE_DAYS, Math.round((endMs - anchorMs) / DAY_MS));
  const toSpan = (startIso: string, endIso: string): Span => ({ start: dayOffset(startIso, anchorMs), end: dayOffset(endIso, anchorMs) });

  const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]));
  const childrenOf = new Map<string, GanttTicketInput[]>();
  const roots: GanttTicketInput[] = [];
  for (const ticket of tickets) {
    if (ticket.parentId && byId.has(ticket.parentId)) {
      const list = childrenOf.get(ticket.parentId) ?? [];
      list.push(ticket);
      childrenOf.set(ticket.parentId, list);
    } else roots.push(ticket);
  }
  roots.sort((a, b) => Number(b.typeParentRule === "none") - Number(a.typeParentRule === "none"));

  const predecessors = new Map<string, string[]>();
  for (const link of links) {
    const list = predecessors.get(link.targetId) ?? [];
    list.push(link.sourceId);
    predecessors.set(link.targetId, list);
  }

  const rows: GanttRow[] = [];
  const seen = new Set<string>();
  const add = (ticket: GanttTicketInput, ancestors: string[]): { startIso: string; endIso: string }[] => {
    if (seen.has(ticket.id)) return [];
    seen.add(ticket.id);
    const children = childrenOf.get(ticket.id) ?? [];
    const done = children.filter((child) => child.category === "done").length;
    const epic = ticket.typeParentRule === "none";
    const row: GanttRow = {
      id: ticket.id,
      kind: epic ? "epic" : "ticket",
      label: ticket.title,
      keyLabel: ticket.key,
      ticketKey: ticket.key,
      expectedUpdatedAt: ticket.updatedAt,
      ancestors,
      childDone: done,
      childTotal: children.length,
      progress: ticket.category === "done" ? 100 : children.length > 0 ? Math.round((done / children.length) * 100) : 0,
      deps: predecessors.get(ticket.id) ?? [],
      shiftable: ticket.startDate !== null && ticket.dueDate !== null,
      dated: false,
      start: 0,
      end: 0,
    };
    rows.push(row);
    const below = children.flatMap((child) => add(child, [...ancestors, ticket.id]));
    const mine = own.get(ticket.id);
    let span = mine;
    if (!span && epic && below.length > 0) {
      span = {
        startIso: below.map((entry) => entry.startIso).sort()[0] as string,
        endIso: below
          .map((entry) => entry.endIso)
          .sort()
          .at(-1) as string,
      };
    }
    if (span) Object.assign(row, { dated: true, ...toSpan(span.startIso, span.endIso) });
    return mine ? [mine, ...below] : below;
  };
  for (const root of roots) add(root, []);
  return {
    rows,
    anchorIso: msToIso(anchorMs),
    rangeDays,
    todayOffset: dayOffset(todayIso, anchorMs),
    sprints: packLanes(
      sprintSpans.map(({ sprint, startIso, endIso }) => ({
        id: sprint.id,
        name: sprint.name,
        state: sprint.state,
        ...toSpan(startIso, endIso),
      })),
      LANE_LABEL_DAYS,
    ),
    releases: packLanes(
      releaseSpans.map(({ release, startIso, endIso }) => {
        const members = tickets.filter((ticket) => ticket.releaseId === release.id);
        return {
          id: release.id,
          name: release.name,
          state: release.state,
          done: members.filter((ticket) => ticket.category === "done").length,
          total: members.length,
          ...toSpan(startIso, endIso),
        };
      }),
      LANE_LABEL_DAYS,
    ),
  };
}

export type Violation = { sourceId: string; targetId: string };

/** `blocks` links whose successor starts before the blocker ends. Sharing that day is allowed. */
export function findViolations(rows: GanttRow[]): Violation[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return rows.flatMap((row) =>
    row.deps.flatMap((sourceId) => {
      const pred = byId.get(sourceId);
      return pred?.dated && row.dated && row.start < pred.end ? [{ sourceId, targetId: row.id }] : [];
    }),
  );
}

/**
 * Dated work that starts before, or ends after, the dates set on its epic.
 * An epic without its own dates spans its descendants, so nothing falls outside it.
 */
export function findOutsideEpic(tickets: GanttTicketInput[]): { id: string; epicId: string }[] {
  const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]));
  const epicOf = (ticket: GanttTicketInput) => {
    const seen = new Set([ticket.id]);
    let parent = ticket.parentId ? byId.get(ticket.parentId) : undefined;
    while (parent && !seen.has(parent.id)) {
      if (parent.typeParentRule === "none") return parent;
      seen.add(parent.id);
      parent = parent.parentId ? byId.get(parent.parentId) : undefined;
    }
    return undefined;
  };
  return tickets.flatMap((ticket) => {
    const span = spanDates(ticket.startDate, ticket.dueDate);
    const epic = span ? epicOf(ticket) : undefined;
    if (!span || !epic) return [];
    const early = epic.startDate !== null && span.startIso < epic.startDate;
    const late = epic.dueDate !== null && span.endIso > epic.dueDate;
    return early || late ? [{ id: ticket.id, epicId: epic.id }] : [];
  });
}
