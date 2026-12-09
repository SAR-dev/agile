/**
 * Jira CSV export reader.
 *
 * Jira's "all fields" CSV has one row per issue, repeated `Comment` columns in
 * chronological order, multi-value fields repeated across columns and custom
 * fields named `Custom field (<display name>)`. Column names are matched
 * case-insensitively; anything unmapped is reported, never guessed.
 */
import { parseCsv } from "@/lib/import/csv";
import type { ImportWarning } from "@/lib/import/types";

export type CsvIssue = {
  key: string;
  projectKey: string;
  number: number;
  summary: string;
  typeName: string;
  statusName: string;
  priorityName: string;
  assigneeName: string | null;
  reporterName: string | null;
  created: string | null;
  updated: string | null;
  labels: string[];
  comments: string[];
  sprintName: string | null;
  parentKey: string | null;
  description: string | null;
  storyPoints: number | null;
};

export type CsvReadResult = { projectKey: string; issues: CsvIssue[]; warnings: ImportWarning[] };

const KNOWN_COLUMNS = new Set([
  "issue key",
  "summary",
  "issue type",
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
  if (!value?.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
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
  const issues: CsvIssue[] = [];
  const recordHeader = header.map((name) => name.trim());

  for (const cells of rows) {
    const record = Object.fromEntries(recordHeader.map((name, index) => [name, cells[index] ?? ""]));
    const key = column(record, ["issue key"])?.trim() ?? "";
    const match = /^([A-Z][A-Z0-9]*)-(\d+)$/.exec(key);
    if (!match) {
      warnings.push({ code: "csv.row-skipped", message: `Row without a valid issue key ("${key}")` });
      continue;
    }
    if (seen.has(key)) {
      warnings.push({ code: "csv.duplicate-key", message: `Issue ${key} appears more than once; the first row wins`, item: key });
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
    issues.push({
      key,
      projectKey: match[1] ?? "IMP",
      number: Number(match[2]),
      summary: column(record, ["summary"])?.trim() ?? "(no summary)",
      typeName: column(record, ["issue type"])?.trim() ?? "Task",
      statusName: column(record, ["status"])?.trim() ?? "To Do",
      priorityName: column(record, ["priority"])?.trim() ?? "Medium",
      assigneeName: column(record, ["assignee"])?.trim() || null,
      reporterName: column(record, ["reporter"])?.trim() || null,
      created: parseDate(column(record, ["created"])),
      updated: parseDate(column(record, ["updated"])),
      labels: (column(record, ["labels"]) ?? "")
        .split(/[;\s]+/)
        .map((label) => label.trim())
        .filter(Boolean),
      comments,
      sprintName: column(record, ["sprint"])?.trim() || null,
      parentKey: column(record, ["parent", "parent key"])?.trim() || null,
      description: column(record, ["description"])?.trim() || null,
      storyPoints: Number.isNaN(storyPoints) ? null : storyPoints,
    });
  }

  const projectKeys = new Set(issues.map((issue) => issue.projectKey));
  if (projectKeys.size > 1) {
    warnings.push({
      code: "csv.multiple-projects",
      message: `The CSV contains ${projectKeys.size} projects; each becomes its own project`,
    });
  }
  return { projectKey: issues[0]?.projectKey ?? "IMP", issues, warnings };
}
