"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { PersonLink } from "@/components/people/person-link";
import { BlockedBadge } from "@/components/tickets/blocked-badge";
import { ChecklistProgressChip } from "@/components/tickets/checklist";
import { LabelChip } from "@/components/tickets/label-color-picker";
import { toPriority } from "@/components/tickets/pickers/types";
import { UserAvatar } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { Lozenge, StatusLozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PriorityIcon, TicketKey, TypeDot } from "@/components/ui/ticket-meta";
import { resolveLabelColor } from "@/lib/projects/constants";
import { rowToneForTicket } from "@/lib/tickets/row-tone";
import { cn } from "@/lib/utils";
import type { TicketRow } from "./tickets-row";

export type TicketGroup = { label: string; tickets: TicketRow[] };

type Props = {
  groups: TicketGroup[];
  groupBy: string;
  colSpan: number;
  /** `YYYY-MM-DD` for overdue/due-soon tones (D8), supplied by the client shell. */
  todayISO: string;
  show: (column: string) => boolean;
  selected: string[];
  sortedIds: string[];
  onToggleSelectAll: (checked: boolean) => void;
  onToggleSelect: (id: string, checked: boolean) => void;
  onOpen: (ticket: TicketRow, opener?: HTMLElement | null) => void;
  workspaceSlug: string;
  /** Currently open ticket key (`ENG-42`), highlighted on its row. */
  selectedKey: string | null;
};

/** The tickets table: header row, group bands and one row per ticket. */
export function TicketsTable({
  groups,
  groupBy,
  colSpan,
  todayISO,
  show,
  selected,
  sortedIds,
  onToggleSelectAll,
  onToggleSelect,
  onOpen,
  workspaceSlug,
  selectedKey,
}: Props) {
  const t = useTranslations("ticketsPage");
  const ti = useTranslations("tickets");
  const tt = useTranslations("sharedUi.rowTone");
  const toneOf = (ticket: TicketRow) => rowToneForTicket(ticket, todayISO);
  const toneLabel = (ticket: TicketRow) => {
    const tone = toneOf(ticket);
    if (tone === "overdue") return tt("overdue");
    if (tone === "due-soon") return tt("dueSoon");
    if (tone === "unassigned") return tt("unassigned");
    if (tone === "blocked") return tt("blocked");
    return null;
  };
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-8">
            <Checkbox
              aria-label={t("selectAll")}
              checked={sortedIds.length > 0 && selected.length === sortedIds.length}
              onCheckedChange={(value) => onToggleSelectAll(value === true)}
            />
          </TableHead>
          {show("Key") ? <TableHead>{t("columnKey")}</TableHead> : null}
          {show("Title") ? <TableHead>{t("columnSummary")}</TableHead> : null}
          {show("Type") ? <TableHead>{t("columnType")}</TableHead> : null}
          {show("Status") ? <TableHead>{t("columnStatus")}</TableHead> : null}
          {show("Priority") ? <TableHead>{t("columnPriority")}</TableHead> : null}
          {show("Assignee") ? <TableHead>{t("columnAssignee")}</TableHead> : null}
          {show("Sprint") ? <TableHead>{t("columnSprint")}</TableHead> : null}
          {show("Release") ? <TableHead>{t("columnRelease")}</TableHead> : null}
          {show("Component") ? <TableHead>{t("columnComponent")}</TableHead> : null}
          {show("Points") ? <TableHead>{t("columnPoints")}</TableHead> : null}
          {show("Labels") ? <TableHead>{t("columnLabels")}</TableHead> : null}
          {show("Checklist") ? <TableHead>{t("columnChecklist")}</TableHead> : null}
          {show("Updated") ? <TableHead>{t("columnUpdated")}</TableHead> : null}
        </TableRow>
      </TableHeader>
      {groups.map((group) => (
        <TableBody key={group.label}>
          {groupBy !== "None" ? (
            <TableRow className="bg-muted/60">
              <TableCell colSpan={colSpan} className="font-semibold capitalize text-foreground">
                {group.label}
              </TableCell>
            </TableRow>
          ) : null}
          {group.tickets.map((ticket) => (
            <TableRow
              key={ticket.id}
              data-selected={selectedKey === ticket.key || undefined}
              onClick={(event) => {
                // Modifier/middle clicks are left to the browser (they apply
                // to the title link); plain clicks anywhere else open the sheet.
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                onOpen(ticket, event.currentTarget);
              }}
              data-tone={toneOf(ticket)}
              className={cn("cursor-pointer", selectedKey === ticket.key && "bg-primary-subtle")}
            >
              <TableCell onClick={(event) => event.stopPropagation()}>
                <Checkbox
                  aria-label={t("selectTicket", { key: ticket.key })}
                  checked={selected.includes(ticket.id)}
                  onCheckedChange={(value) => onToggleSelect(ticket.id, value === true)}
                />
              </TableCell>
              {show("Key") ? (
                <TableCell>
                  <span className="text-left">
                    <TicketKey projectKey={ticket.projectKey} number={ticket.number} />
                  </span>
                </TableCell>
              ) : null}
              {show("Title") ? (
                <TableCell className="max-w-72">
                  <span className="flex max-w-full items-center gap-1.5">
                    <Link
                      href={`/w/${workspaceSlug}/tickets/${ticket.key}`}
                      aria-label={
                        toneLabel(ticket)
                          ? ti("openTicketTone", {
                              base: ti("openTicket", { key: ticket.key, title: ticket.title }),
                              tone: toneLabel(ticket),
                            })
                          : ti("openTicket", { key: ticket.key, title: ticket.title })
                      }
                      className="min-w-0 truncate hover:text-primary"
                      onClick={(event) => {
                        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                        event.preventDefault();
                        event.stopPropagation();
                        onOpen(ticket, event.currentTarget);
                      }}
                    >
                      {ticket.title}
                    </Link>
                    <BlockedBadge count={ticket.blocked ? 1 : 0} />
                    {/* Only dates get a marker: blocked has its badge, unassigned shows in its column. */}
                    {toneOf(ticket) === "overdue" ? <span className="shrink-0 text-xs text-destructive">{tt("overdue")}</span> : null}
                    {toneOf(ticket) === "due-soon" ? <span className="shrink-0 text-xs text-muted-foreground">{tt("dueSoon")}</span> : null}
                  </span>
                </TableCell>
              ) : null}
              {show("Type") ? (
                <TableCell>
                  <TypeDot type={ticket.type} color={ticket.typeColor} label={ticket.typeName} />
                </TableCell>
              ) : null}
              {show("Status") ? (
                <TableCell>
                  <StatusLozenge category={ticket.category} label={ticket.statusName} />
                </TableCell>
              ) : null}
              {show("Priority") ? (
                <TableCell>
                  <PriorityIcon priority={toPriority(ticket.priority)} />
                </TableCell>
              ) : null}
              {show("Assignee") ? (
                <TableCell>
                  {ticket.assignee ? (
                    <span className="flex items-center gap-1.5">
                      <PersonLink id={ticket.assignee.id} className="inline-flex min-w-0 items-center gap-2">
                        <UserAvatar
                          id={ticket.assignee.id}
                          name={ticket.assignee.name}
                          src={ticket.assignee.avatarUrl}
                          className="size-5"
                        />
                        <span className="truncate">{ticket.assignee.name}</span>
                      </PersonLink>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
              ) : null}
              {show("Sprint") ? <TableCell className="text-xs text-muted-foreground">{ticket.sprintName ?? "—"}</TableCell> : null}
              {show("Release") ? <TableCell className="text-xs text-muted-foreground">{ticket.releaseName ?? "—"}</TableCell> : null}
              {show("Component") ? <TableCell className="text-xs text-muted-foreground">{ticket.componentName ?? "—"}</TableCell> : null}
              {show("Points") ? <TableCell className="font-mono text-xs">{ticket.points ?? "—"}</TableCell> : null}
              {show("Labels") ? (
                <TableCell>
                  <span className="flex gap-1" title={ticket.labels.map((label) => label.name).join(", ")}>
                    {ticket.labels.slice(0, 1).map((label) => (
                      <LabelChip key={label.id} label={label.name} color={resolveLabelColor(label.color)} />
                    ))}
                    {ticket.labels.length > 1 ? <Lozenge>+{ticket.labels.length - 1}</Lozenge> : null}
                  </span>
                </TableCell>
              ) : null}
              {show("Checklist") ? (
                <TableCell>
                  {ticket.checklistTotal > 0 ? (
                    <ChecklistProgressChip done={ticket.checklistDone} total={ticket.checklistTotal} />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
              ) : null}
              {show("Updated") ? <TableCell className="text-xs text-muted-foreground">{ticket.updatedAt}</TableCell> : null}
            </TableRow>
          ))}
        </TableBody>
      ))}
    </Table>
  );
}
