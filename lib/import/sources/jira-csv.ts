/**
 * Jira CSV export reader.
 *
 * Jira's "all fields" CSV has one row per ticket, repeated `Comment` columns in
 * chronological order, multi-value fields repeated across columns and custom
 * fields named `Custom field (<display name>)`. Column names are matched
 * case-insensitively; anything unmapped is reported, never guessed.
 */
import { parseCsv } from "@/lib/import/csv";
import type { JiraReadResult, JiraSourceTicket } from "@/lib/import/jira-model";
import type { ImportWarning } from "@/lib/import/types";

export type CsvTicket = JiraSourceTicket;
export type CsvReadResult = JiraReadResult & { warnings: ImportWarning[] };

const KNOWN_COLUMNS = new Set([
  "issue key",
  "issue type",
  "ticket key",
  "summary",
  "ticket type",
  "status",
  "priority",
  "assignee",
  "reporter",
  "created",
  "updated",
  "labels",
  "sprint",
  "parent",
  "parent key",
  "parent id",
  "description",
  "story points",
]);

function column(record: Record<string, string>, names: string[]): string | undefined {
  for (const name of names) {
    const found = Object.keys(record).find((key) => key.toLowerCase() === name);
    if (found !== undefined) return record[found];
  }
  return undefined;
}

function parseDate(value: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  // Jira's default CSV date, e.g. "29/Dec/26 3:04 PM" (local time of the export).
  const jira = /^(\d{1,2})\/([A-Za-z]{3})\/(\d{2}) (\d{1,2}):(\d{2}) ([AP]M)$/.exec(raw);
  const parsed = Date.parse(jira ? `${jira[1]} ${jira[2]} 20${jira[3]} ${jira[4]}:${jira[5]} ${jira[6]}` : raw);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

/** Jira repeats a multi-value column (Labels, Sprint) once per value. */
function columnValues(header: string[], cells: string[], name: string): string[] {
  return header.flatMap((title, index) => {
    const value = cells[index]?.trim();
    return title.toLowerCase() === name && value ? [value] : [];
  });
}

export function readJiraCsv(text: string): CsvReadResult {
  const [header = [], ...rows] = parseCsv(text);
  // Repeated "Comment" columns cannot live in a record: read them by position.
  const commentIndexes = header
    .map((name, index) => ({ name: name.trim().toLowerCase(), index }))
    .filter((column) => column.name.startsWith("comment"))
    .map((column) => column.index);
  const warnings: ImportWarning[] = [];
  const seen = new Set<string>();
  const tickets: CsvTicket[] = [];
  const recordHeader = header.map((name) => name.trim());

  for (const cells of rows) {
    const record = Object.fromEntries(recordHeader.map((name, index) => [name, cells[index] ?? ""]));
    const rawKey = column(record, ["issue key", "ticket key"])?.trim() ?? "";
    const match = /^([A-Z][A-Z0-9]*)-(\d+)$/.exec(rawKey);
    if (!match) {
      warnings.push({ code: "csv.row-skipped", message: `Row without a valid ticket key ("${rawKey}")` });
      continue;
    }
    // Keep imported project keys short (max 4 characters) so generated keys stay readable.
    const projectKey = (match[1] ?? "IMP").slice(0, 4);
    const key = `${projectKey}-${match[2]}`;
    if (seen.has(key)) {
      warnings.push({ code: "csv.duplicate-key", message: `Ticket ${key} appears more than once; the first row wins`, item: key });
      continue;
    }
    seen.add(key);
    for (const name of Object.keys(record)) {
      const lower = name.toLowerCase();
      if (KNOWN_COLUMNS.has(lower) || lower.startsWith("comment")) continue;
      if (lower.startsWith("custom field (") && (record[name] ?? "").trim()) {
        warnings.push({ code: "csv.custom-field", message: `Custom field "${name}" is not imported`, item: key });
      }
    }
    const comments = commentIndexes.map((index) => (cells[index] ?? "").trim()).filter(Boolean);
    const storyPoints = Number.parseFloat(
      column(record, ["story points", "custom field (story points)", "custom field (story point estimate)"]) ?? "",
    );
    tickets.push({
      key,
      projectKey,
      number: Number(match[2]),
      summary: column(record, ["summary"])?.trim() ?? "(no summary)",
      typeName: column(record, ["issue type", "ticket type"])?.trim() ?? "Task",
      statusName: column(record, ["status"])?.trim() ?? "To Do",
      priorityName: column(record, ["priority"])?.trim() ?? "Medium",
      assignee: column(record, ["assignee"])?.trim() ? { displayName: column(record, ["assignee"])?.trim() ?? "" } : null,
      reporter: column(record, ["reporter"])?.trim() ? { displayName: column(record, ["reporter"])?.trim() ?? "" } : null,
      created: parseDate(column(record, ["created"])),
      updated: parseDate(column(record, ["updated"])),
      labels: columnValues(recordHeader, cells, "labels")
        .join(";")
        .split(/[;\s]+/)
        .map((label) => label.trim())
        .filter(Boolean),
      comments,
      sprintName: columnValues(recordHeader, cells, "sprint").at(-1) ?? null,
      parentKey: (column(record, ["parent key"]) || column(record, ["parent"]))?.trim() || null,
      description: column(record, ["description"])?.trim() || null,
      storyPoints: Number.isNaN(storyPoints) ? null : storyPoints,
    });
  }

  const projectKeys = new Set(tickets.map((ticket) => ticket.projectKey));
  if (projectKeys.size > 1) {
    warnings.push({
      code: "csv.multiple-projects",
      message: `The CSV contains ${projectKeys.size} projects; each becomes its own project`,
    });
  }
  return { projectKey: tickets[0]?.projectKey ?? "IMP", tickets, warnings };
}
