/**
 * URL → report filters, shared by the workspace and project Reports pages. On a
 * project page the project comes from the path, so `?project=` is never read.
 */

import { type ReportView, reportViewFromParam } from "@/lib/nav/views";

const DAY_MS = 86_400_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ReportSearchParams = Record<string, string | string[] | undefined>;

export type ReportQuery = {
  view: ReportView;
  projectKey: string | null;
  typeKey: string | null;
  assigneeId: string | null;
  from: Date;
  /** Last day shown, inclusive. */
  to: Date;
  toExclusive: Date;
  /** What the filter bar shows, as strings. */
  initial: { project: string; type: string; assignee: string; from: string; to: string };
};

function dayStart(value: string | undefined, fallback: Date): Date {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

/** `projectKey` set means a project page. Defaults to the last 90 days, capped at 366. */
export function parseReportQuery(query: ReportSearchParams, projectKey?: string, now = new Date()): ReportQuery {
  const param = (key: string) => (typeof query[key] === "string" ? (query[key] as string) : undefined);
  const today = new Date(now);
  today.setUTCHours(0, 0, 0, 0);
  const to = dayStart(param("to"), today);
  let from = dayStart(param("from"), new Date(to.getTime() - 89 * DAY_MS));
  if (from > to) from = to;
  if (to.getTime() - from.getTime() > 366 * DAY_MS) from = new Date(to.getTime() - 366 * DAY_MS);
  const project = projectKey ? "" : (param("project") ?? "");
  const type = param("type") ?? "";
  const assignee = param("assignee") ?? "";
  return {
    view: reportViewFromParam(param("view")),
    projectKey: projectKey ?? (project || null),
    typeKey: type || null,
    assigneeId: UUID_RE.test(assignee) ? assignee : null,
    from,
    to,
    toExclusive: new Date(to.getTime() + DAY_MS),
    initial: { project, type, assignee, from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) },
  };
}
