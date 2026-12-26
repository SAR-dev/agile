/**
 * CSV export (D10a; shared with B9 later): RFC 4180 rendering from rows the
 * page already loaded, so exports always match what the user sees and every
 * permission the page applied still holds. Cells that could be read as a
 * spreadsheet formula are neutralised with a leading apostrophe.
 */

export function escapeCsvCell(value: string): string {
  const guarded = /^[\s\p{Cc}]*[=+\-@]/u.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

/** Header + rows as CRLF-terminated text (no BOM; `downloadCsv` adds it for Excel). */
export function toCsv(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  const lines = [headers, ...rows].map((cells) => cells.map(escapeCsvCell).join(","));
  return `${lines.join("\r\n")}\r\n`;
}

export type ExportTicketRow = {
  key: string;
  title: string;
  typeName: string;
  statusName: string;
  category: string;
  priority: string;
  assigneeName: string | null;
  reporterName: string;
  points: number | null;
  labels: readonly string[];
  epicTitle: string | null;
  sprintName: string | null;
  dueDate: string | null;
  updatedAt: string;
  blocked: boolean;
};

const TICKET_HEADERS = [
  "Ticket key",
  "Summary",
  "Ticket Type",
  "Status",
  "Category",
  "Priority",
  "Assignee",
  "Reporter",
  "Points",
  "Labels",
  "Epic",
  "Sprint",
  "Due date",
  "Updated",
  "Blocked",
] as const;

/** Tickets-list export: one row per ticket, labels joined with `; `. */
export function buildTicketsCsv(rows: readonly ExportTicketRow[]): string {
  return toCsv(
    TICKET_HEADERS,
    rows.map((row) => [
      row.key,
      row.title,
      row.typeName,
      row.statusName,
      row.category,
      row.priority,
      row.assigneeName ?? "",
      row.reporterName,
      row.points === null ? "" : String(row.points),
      row.labels.join("; "),
      row.epicTitle ?? "",
      row.sprintName ?? "",
      row.dueDate ?? "",
      row.updatedAt,
      row.blocked ? "yes" : "no",
    ]),
  );
}

export type ExportSprintRow = {
  key: string;
  title: string;
  statusName: string;
  points: number | null;
  outcome: string;
};

/** Sprint-report export: one row per scoped ticket with its outcome. */
export function buildSprintCsv(rows: readonly ExportSprintRow[]): string {
  return toCsv(
    ["Ticket key", "Summary", "Status", "Points", "Outcome"],
    rows.map((row) => [row.key, row.title, row.statusName, row.points === null ? "" : String(row.points), row.outcome]),
  );
}

/** Filesystem-safe `.csv` name from label parts, e.g. `ENG-sprint-12-report.csv`. */
export function csvFilename(parts: readonly string[]): string {
  const slug = parts
    .map((part) =>
      part
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, "-")
        .replace(/^-+|-+$/g, ""),
    )
    .filter(Boolean)
    .join("-");
  return `${slug || "export"}.csv`;
}

/** Browser download with a UTF-8 BOM so spreadsheet apps read non-ASCII titles correctly. */
export function downloadCsv(filename: string, csvText: string): void {
  const blob = new Blob([`\uFEFF${csvText}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
