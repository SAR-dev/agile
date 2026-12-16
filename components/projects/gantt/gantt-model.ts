/**
 * Pure scheduling model for the interactive Gantt roadmap (promoted from the
 * `/showcase` Gantt demo, adapted from demo day-offsets to real ISO dates).
 * Spans use the showcase's inclusive-end semantics: a successor may start on
 * the day its predecessor ends (`start >= pred.end` is not a violation).
 */

export const DAY_MS = 86_400_000;
export const ROW_H = 36;

export type Zoom = "day" | "week" | "month" | "quarter";
export const PX_PER_DAY: Record<Zoom, number> = { day: 36, week: 16, month: 6, quarter: 2.5 };

export type Span = { start: number; end: number };

export type GanttIssueInput = {
  id: string;
  key: string;
  title: string;
  category: string;
  typeParentRule: string;
  parentId: string | null;
  startDate: string | null;
  dueDate: string | null;
  releaseId: string | null;
  childDone: number;
  childTotal: number;
  updatedAt: string;
};

export type GanttReleaseInput = {
  id: string;
  name: string;
  state: string;
  startDate: string | null;
  releaseDate: string | null;
};

export type GanttLinkInput = { sourceId: string; targetId: string };

export type GanttRow = Span & {
  id: string;
  kind: "release" | "epic" | "issue";
  label: string;
  /** Short key shown in the left column (issue key, or the release name). */
  keyLabel: string;
  /** Epic issue id this row belongs to, when it is an epic child. */
  groupId?: string;
  progress: number;
  /** Row ids that block this row (predecessors). */
  deps: string[];
  /** Present on issue/epic rows: the issue key used by the reschedule service. */
  issueKey?: string;
  /** Present on issue rows: optimistic-locking marker the row was loaded with. */
  expectedUpdatedAt?: string;
};

export type Shift = { id: string; label: string; from: Span; to: Span };

export type BuiltGantt = {
  rows: GanttRow[];
  anchorIso: string;
  rangeDays: number;
  todayOffset: number;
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
  if (edge === "left") return { start: Math.min(span.end - 1, Math.max(0, span.start + days)), end: span.end };
  return { start: span.start, end: Math.max(span.start + 1, span.end + days) };
}

/**
 * Place `id` at `span` and push every successor that would now start before its predecessor ends.
 * Only rows downstream of the moved row can shift (a violation elsewhere is not this move's
 * business), and the moved row stays where the user put it. Returns the resulting rows and, per
 * shifted row, its original and new span. Cycle-safe: passes are bounded by the row count.
 */
export function computeShifts(rows: GanttRow[], id: string, span: Span): { rows: GanttRow[]; shifts: Shift[] } {
  const next = rows.map((row) => (row.id === id ? { ...row, ...span } : { ...row, deps: [...row.deps] }));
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
      if (!downstream.has(row.id)) continue;
      for (const depId of row.deps) {
        const pred = byId.get(depId);
        if (!pred || row.start >= pred.end) continue;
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
      label: row.issueKey ? `${row.issueKey} ${row.label}` : row.label,
      from: original.get(row.id) as Span,
      to: { start: row.start, end: row.end },
    }));
  return { rows: next, shifts };
}

export type HeaderSegment = { offset: number; days: number; date: Date };

/**
 * Split the visible range into header cells for a zoom level: every day, every Monday, every
 * month start or every quarter start. Offsets are days from the anchor (its UTC midnight).
 */
export function headerSegments(zoom: Zoom, anchorIso: string, rangeDays: number): HeaderSegment[] {
  const anchorMs = isoDayMs(anchorIso) ?? 0;
  const starts: number[] = [0];
  for (let offset = 1; offset < rangeDays; offset += 1) {
    const date = new Date(anchorMs + offset * DAY_MS);
    const isStart =
      zoom === "day"
        ? true
        : zoom === "week"
          ? date.getUTCDay() === 1
          : zoom === "month"
            ? date.getUTCDate() === 1
            : date.getUTCDate() === 1 && date.getUTCMonth() % 3 === 0;
    if (isStart) starts.push(offset);
  }
  return starts.map((offset, index) => ({
    offset,
    days: (starts[index + 1] ?? rangeDays) - offset,
    date: new Date(anchorMs + offset * DAY_MS),
  }));
}

const MIN_RANGE_DAYS = 90;

/**
 * Build timeline rows from releases, epics (+ dated children), standalone dated issues and
 * `blocks` links. Undated issues are excluded (they still show in epic progress below the
 * timeline). Epic spans derive from their children when the epic itself is undated.
 */
export function buildGanttRows(input: {
  issues: GanttIssueInput[];
  releases: GanttReleaseInput[];
  links: GanttLinkInput[];
  todayIso: string;
}): BuiltGantt {
  const { issues, releases, links, todayIso } = input;
  type Dated = { issue: GanttIssueInput; startIso: string; endIso: string };
  const dated = new Map<string, Dated>();
  for (const issue of issues) {
    const span = spanDates(issue.startDate, issue.dueDate);
    if (span) dated.set(issue.id, { issue, ...span });
  }

  const releaseStats = new Map<string, { done: number; total: number }>();
  for (const issue of issues) {
    if (!issue.releaseId) continue;
    const entry = releaseStats.get(issue.releaseId) ?? { done: 0, total: 0 };
    entry.total += 1;
    if (issue.category === "done") entry.done += 1;
    releaseStats.set(issue.releaseId, entry);
  }

  const epics = issues.filter((issue) => issue.typeParentRule === "none");
  const epicIds = new Set(epics.map((epic) => epic.id));
  const childrenOf = (epicId: string) => issues.filter((issue) => issue.parentId === epicId && dated.has(issue.id));

  // Anchor/range over every dated span plus today, padded so bars never hug the edges.
  const points: number[] = [isoDayMs(todayIso) ?? 0];
  for (const entry of dated.values()) {
    points.push(isoDayMs(entry.startIso) ?? 0, isoDayMs(entry.endIso) ?? 0);
  }
  const releaseSpans: { release: GanttReleaseInput; startIso: string; endIso: string }[] = [];
  for (const release of releases) {
    const span = spanDates(release.startDate, release.releaseDate);
    if (!span) continue;
    releaseSpans.push({ release, ...span });
    points.push(isoDayMs(span.startIso) ?? 0, isoDayMs(span.endIso) ?? 0);
  }
  const anchorMs = Math.min(...points) - 7 * DAY_MS;
  const anchorIso = msToIso(anchorMs);
  const rangeDays = Math.max(MIN_RANGE_DAYS, Math.round((Math.max(...points) - anchorMs) / DAY_MS) + 14);
  const todayOffset = dayOffset(todayIso, anchorMs);
  const toSpan = (startIso: string, endIso: string): Span => ({ start: dayOffset(startIso, anchorMs), end: dayOffset(endIso, anchorMs) });

  const predecessors = new Map<string, string[]>();
  for (const link of links) {
    if (!dated.has(link.sourceId) || !dated.has(link.targetId)) continue;
    const list = predecessors.get(link.targetId) ?? [];
    list.push(link.sourceId);
    predecessors.set(link.targetId, list);
  }

  const rows: GanttRow[] = [];
  for (const { release, startIso, endIso } of releaseSpans) {
    const stats = releaseStats.get(release.id) ?? { done: 0, total: 0 };
    rows.push({
      id: `release:${release.id}`,
      kind: "release",
      label: release.name,
      keyLabel: release.name,
      progress: stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : 0,
      deps: [],
      ...toSpan(startIso, endIso),
    });
  }

  const issueRow = (entry: Dated, groupId?: string): GanttRow => ({
    id: entry.issue.id,
    kind: "issue",
    label: entry.issue.title,
    keyLabel: entry.issue.key,
    groupId,
    progress:
      entry.issue.category === "done"
        ? 100
        : entry.issue.childTotal > 0
          ? Math.round((entry.issue.childDone / entry.issue.childTotal) * 100)
          : 0,
    deps: predecessors.get(entry.issue.id) ?? [],
    issueKey: entry.issue.key,
    expectedUpdatedAt: entry.issue.updatedAt,
    ...toSpan(entry.startIso, entry.endIso),
  });

  for (const epic of epics) {
    const children = childrenOf(epic.id);
    const own = dated.get(epic.id);
    if (!own && children.length === 0) continue;
    const startIso = own?.startIso ?? children.map((child) => dated.get(child.id)?.startIso ?? "").sort()[0] ?? todayIso;
    const endIso =
      own?.endIso ??
      children
        .map((child) => dated.get(child.id)?.endIso ?? "")
        .sort()
        .at(-1) ??
      todayIso;
    rows.push({
      id: epic.id,
      kind: "epic",
      label: epic.title,
      keyLabel: epic.key,
      progress: epic.childTotal > 0 ? Math.round((epic.childDone / epic.childTotal) * 100) : 0,
      deps: predecessors.get(epic.id) ?? [],
      issueKey: epic.key,
      expectedUpdatedAt: epic.updatedAt,
      ...toSpan(startIso, endIso),
    });
    for (const child of children) {
      const entry = dated.get(child.id);
      if (entry) rows.push(issueRow(entry, epic.id));
    }
  }

  for (const issue of issues) {
    if (issue.typeParentRule === "none") continue;
    if (issue.parentId && epicIds.has(issue.parentId)) continue;
    const entry = dated.get(issue.id);
    if (entry) rows.push(issueRow(entry));
  }

  return { rows, anchorIso, rangeDays, todayOffset };
}
