import { buildIssuesCsv, csvFilename, downloadCsv } from "@/lib/export/csv";
import { formatIssueKey } from "@/lib/utils";
import type { IssueRow } from "./issues-row";

/**
 * Downloads the accumulated rows as CSV. `onTruncated` fires when the server-side
 * total is larger than the pages loaded so far, so the caller can warn.
 */
export function exportIssuesCsv(
  rows: IssueRow[],
  projectKey: string,
  totalIssues: number | undefined,
  onTruncated?: (shown: number, total: number) => void,
) {
  downloadCsv(
    csvFilename([projectKey, "issues"]),
    buildIssuesCsv(
      rows.map((row) => ({
        key: formatIssueKey(row.projectKey, row.number),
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
  if (totalIssues !== undefined && totalIssues > rows.length) onTruncated?.(rows.length, totalIssues);
}
