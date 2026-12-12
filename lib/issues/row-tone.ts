import type { RowTone } from "@/components/ui/row-tone";

/**
 * Attribute highlighting for the issues table (D8): one tone per row, most
 * severe first — overdue beats blocked beats due-soon beats unassigned.
 * Due-soon mirrors the D7 alert window (due today or tomorrow). Completed
 * issues are never highlighted. Pure: pass today's ISO date explicitly.
 */

export type ToneIssue = {
  dueDate: string | null;
  category: string;
  assignee: { id: string } | null;
  blocked: boolean;
};

function addDaysISO(iso: string, days: number): string {
  const date = new Date(Date.parse(`${iso}T00:00:00Z`));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function rowToneForIssue(issue: ToneIssue, todayISO: string): RowTone {
  if (issue.category === "done") return "none";
  if (issue.dueDate && issue.dueDate < todayISO) return "overdue";
  if (issue.blocked) return "blocked";
  if (issue.dueDate && issue.dueDate <= addDaysISO(todayISO, 1)) return "due-soon";
  if (!issue.assignee) return "unassigned";
  return "none";
}

/** Tones actually present in a row set, in legend order (for RowToneLegend). */
export function tonesPresent(issues: readonly ToneIssue[], todayISO: string): Exclude<RowTone, "none">[] {
  const order: Exclude<RowTone, "none">[] = ["overdue", "due-soon", "unassigned", "blocked"];
  const found = new Set(issues.map((issue) => rowToneForIssue(issue, todayISO)));
  return order.filter((tone) => found.has(tone));
}
