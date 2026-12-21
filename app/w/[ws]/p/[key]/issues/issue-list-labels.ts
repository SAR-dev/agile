"use client";

import { useTranslations } from "next-intl";
import { COLUMNS, type IssueRow } from "./issues-row";

/** Rows grouped under one heading, in first-seen order. */
export type IssueGroups = { label: string; issues: IssueRow[] }[];

/** Splits rows into the groups the table renders, in the order the labels first appear. */
export function groupIssueRows(rows: IssueRow[], labelFor: (issue: IssueRow) => string): IssueGroups {
  const byLabel = new Map<string, IssueRow[]>();
  for (const issue of rows) {
    const label = labelFor(issue);
    const bucket = byLabel.get(label) ?? [];
    bucket.push(issue);
    byLabel.set(label, bucket);
  }
  return [...byLabel].map(([label, issues]) => ({ label, issues }));
}

/**
 * Every label the issue list resolves through translations: the visible columns
 * (and the ids behind them), the built-in saved views, and the grouping headings.
 */
export function useIssueListLabels(groupBy: string) {
  const t = useTranslations("issuesPage");
  const ti = useTranslations("issues");
  const te = useTranslations("enums");

  const columnLabels: Record<string, string> = {
    Key: t("columnKey"),
    Title: t("columnTitle"),
    Type: t("columnType"),
    Status: t("columnStatus"),
    Priority: t("columnPriority"),
    Assignee: t("columnAssignee"),
    Sprint: t("columnSprint"),
    Release: t("columnRelease"),
    Component: t("columnComponent"),
    Points: t("columnPoints"),
    Labels: t("columnLabels"),
    Checklist: t("columnChecklist"),
    Updated: t("columnUpdated"),
  };
  const columnLabel = (column: string) => columnLabels[column] ?? column;
  const columnId = (label: string) => COLUMNS.find((column) => columnLabel(column) === label) ?? label;

  const savedFilters = [
    { id: "mine", label: t("savedMine") },
    { id: "blocked", label: t("savedBlocked") },
    { id: "bugs", label: t("savedBugs") },
    { id: "watching", label: t("savedWatching") },
  ];

  const groupLabel = (issue: IssueRow) => {
    if (groupBy === "Status") return te(`issueStatus.${issue.status}`);
    if (groupBy === "Assignee") return issue.assignee?.name ?? ti("unassigned");
    if (groupBy === "Epic") return issue.epicTitle ?? t("noEpic");
    if (groupBy === "Release") return issue.releaseName ?? t("noRelease");
    if (groupBy === "Component") return issue.componentName ?? t("noComponent");
    return t("allIssues");
  };

  return { columnLabel, columnId, savedFilters, groupLabel };
}
