import { buildTicketsCsv, csvFilename, downloadCsv } from "@/lib/export/csv";
import { formatTicketKey } from "@/lib/utils";
import type { TicketRow } from "./tickets-row";

/**
 * Downloads the accumulated rows as CSV. `onTruncated` fires when the server-side
 * total is larger than the pages loaded so far, so the caller can warn.
 */
export function exportTicketsCsv(
  rows: TicketRow[],
  projectKey: string,
  totalTickets: number | undefined,
  onTruncated?: (shown: number, total: number) => void,
) {
  downloadCsv(
    csvFilename([projectKey, "tickets"]),
    buildTicketsCsv(
      rows.map((row) => ({
        key: formatTicketKey(row.projectKey, row.number),
        title: row.title,
        typeName: row.typeName,
        statusName: row.statusName,
        category: row.category,
        priority: row.priority,
        assigneeName: row.assignee?.name ?? null,
        reporterName: row.reporter.name,
        points: row.points,
        labels: row.labels.map((label) => label.name),
        epicTitle: row.epicTitle,
        sprintName: row.sprintName,
        dueDate: row.dueDate,
        updatedAt: row.updatedAt,
        blocked: row.blocked,
      })),
    ),
  );
  if (totalTickets !== undefined && totalTickets > rows.length) onTruncated?.(rows.length, totalTickets);
}
