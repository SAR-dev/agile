"use client";

import { useTranslations } from "next-intl";
import { COLUMNS, type TicketRow } from "./tickets-row";

/** Rows grouped under one heading, in first-seen order. */
export type TicketGroups = { label: string; tickets: TicketRow[] }[];

/** Splits rows into the groups the table renders, in the order the labels first appear. */
export function groupTicketRows(rows: TicketRow[], labelFor: (ticket: TicketRow) => string): TicketGroups {
  const byLabel = new Map<string, TicketRow[]>();
  for (const ticket of rows) {
    const label = labelFor(ticket);
    const bucket = byLabel.get(label) ?? [];
    bucket.push(ticket);
    byLabel.set(label, bucket);
  }
  return [...byLabel].map(([label, tickets]) => ({ label, tickets }));
}

/**
 * Every label the ticket list resolves through translations: the visible columns
 * (and the ids behind them), the built-in saved views, and the grouping headings.
 */
export function useTicketListLabels(groupBy: string) {
  const t = useTranslations("ticketsPage");
  const ti = useTranslations("tickets");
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

  const groupLabel = (ticket: TicketRow) => {
    if (groupBy === "Status") return te(`ticketStatus.${ticket.status}`);
    if (groupBy === "Assignee") return ticket.assignee?.name ?? ti("unassigned");
    if (groupBy === "Epic") return ticket.epicTitle ?? t("noEpic");
    if (groupBy === "Release") return ticket.releaseName ?? t("noRelease");
    if (groupBy === "Component") return ticket.componentName ?? t("noComponent");
    return t("allTickets");
  };

  return { columnLabel, columnId, savedFilters, groupLabel };
}
