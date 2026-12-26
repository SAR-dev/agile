"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { BacklogRow, type BacklogRowProps } from "@/components/board/backlog-row";
import { CreateTicketDialog } from "@/components/tickets/create-ticket-dialog";
import { Button } from "@/components/ui/button";
import { ResultCount } from "@/components/ui/result-count";
import { cn, formatTicketKey } from "@/lib/utils";
import type { TicketView } from "./backlog-types";

const CREATE_TRIGGER_CLASS = "h-8 w-full justify-center border border-dashed border-border-strong text-muted-foreground";

function SectionDropZone({ id, children }: { id: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={cn("flex flex-col gap-0.5 rounded-lg p-0.5 transition-colors", isOver && "bg-accent/60")}>
      {children}
    </div>
  );
}

type Props = {
  id: string;
  header: ReactNode;
  collapsed: boolean;
  onToggle: () => void;
  /** The row's held move, if it has one. */
  pendingFor: (id: string) => BacklogRowProps["pending"];
  dragDisabled: boolean;
  sectionTickets: TicketView[];
  /** Unfiltered tickets, used for the honest "shown of total" count. */
  allTickets: TicketView[];
  /** Server totals per section id ("backlog" or sprint id) for honest counts (A2a). */
  sectionTotals?: Record<string, number>;
  workspaceId: string;
  projectKey: string;
  workspaceSlug: string;
  selectedIds: string[];
  setSelectedIds: Dispatch<SetStateAction<string[]>>;
  onOpenTicket: (ticket: TicketView, opener?: HTMLElement | null) => void;
};

/** One collapsible backlog section: drop zone, sortable rows and its create-ticket trigger. */
export function BacklogSection({
  id,
  header,
  collapsed: isCollapsed,
  onToggle,
  pendingFor,
  dragDisabled,
  sectionTickets,
  allTickets,
  sectionTotals,
  workspaceId,
  projectKey,
  workspaceSlug,
  selectedIds,
  setSelectedIds,
  onOpenTicket,
}: Props) {
  const t = useTranslations("backlog");
  const tn = useTranslations("nav");
  const Icon = isCollapsed ? ChevronRight : ChevronDown;

  const renderRows = (rows: TicketView[]) => (
    <SortableContext items={rows.map((ticket) => ticket.id)} strategy={verticalListSortingStrategy}>
      {rows.map((ticket) => (
        <BacklogRow
          key={ticket.id}
          id={ticket.id}
          projectKey={ticket.projectKey}
          number={ticket.number}
          title={ticket.title}
          type={ticket.type}
          typeColor={ticket.typeColor}
          typeName={ticket.typeName}
          priority={ticket.priority}
          category={ticket.category}
          statusName={ticket.statusName}
          points={ticket.points}
          assignee={ticket.assignee}
          selected={selectedIds.includes(ticket.id)}
          pending={pendingFor(ticket.id)}
          dragDisabled={dragDisabled}
          onSelectChange={(checked) => setSelectedIds((prev) => (checked ? [...prev, ticket.id] : prev.filter((id) => id !== ticket.id)))}
          href={`/w/${workspaceSlug}/tickets/${formatTicketKey(ticket.projectKey, ticket.number)}`}
          onOpen={(opener) => onOpenTicket(ticket, opener)}
        />
      ))}
    </SortableContext>
  );

  return (
    <section className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={isCollapsed ? t("expand", { label: id }) : t("collapse", { label: id })}
          aria-expanded={!isCollapsed}
          onClick={onToggle}
          className="rounded-md p-0.5 text-muted-foreground hover:bg-accent"
        >
          <Icon className="size-4" />
        </button>
        {/* The header fills the rest of the row so its own spacer can push the sprint action to the right edge. */}
        <div className="min-w-0 flex-1">{header}</div>
      </div>
      {isCollapsed ? null : (
        <SectionDropZone id={id}>
          {renderRows(sectionTickets)}
          {sectionTickets.length === 0 ? (
            <div className="flex h-8 items-center justify-center rounded-md border border-dashed border-border text-xs text-muted-foreground">
              {t("dropTickets")}
            </div>
          ) : null}
        </SectionDropZone>
      )}
      {(() => {
        const total = sectionTotals?.[id];
        const shown = allTickets.filter((ticket) => (id === "backlog" ? ticket.sprintId === null : ticket.sprintId === id)).length;
        return total !== undefined && total > shown ? <ResultCount shown={shown} total={total} /> : null;
      })()}
      {isCollapsed ? null : (
        <CreateTicketDialog
          workspaceId={workspaceId}
          projectKey={projectKey}
          defaultSprintId={id === "backlog" ? undefined : id}
          trigger={
            <Button type="button" variant="ghost" size="sm" className={CREATE_TRIGGER_CLASS}>
              {tn("create")}
            </Button>
          }
        />
      )}
    </section>
  );
}
