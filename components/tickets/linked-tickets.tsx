"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { SummaryList } from "@/components/disclosure/summary-list";
import { type StatusCategory, StatusLozenge } from "@/components/ui/lozenge";
import { TicketKey, TypeDot } from "@/components/ui/ticket-meta";
import { cn, formatTicketKey } from "@/lib/utils";

export type TicketRelation = "blocks" | "is blocked by" | "relates to" | "duplicates" | "is duplicated by";
export type LinkedTicket = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  status: string;
  statusName: string;
  category: StatusCategory;
  type?: string;
  typeName?: string;
  typeColor?: string;
};
export type LinkGroup = { relation: TicketRelation; tickets: LinkedTicket[] };

const RELATION_KEYS: Record<
  TicketRelation,
  | "ticketRelation.blocks"
  | "ticketRelation.isBlockedBy"
  | "ticketRelation.relatesTo"
  | "ticketRelation.duplicates"
  | "ticketRelation.isDuplicatedBy"
> = {
  blocks: "ticketRelation.blocks",
  "is blocked by": "ticketRelation.isBlockedBy",
  "relates to": "ticketRelation.relatesTo",
  duplicates: "ticketRelation.duplicates",
  "is duplicated by": "ticketRelation.isDuplicatedBy",
};

type LinkedTicketsProps = {
  groups: LinkGroup[];
  onOpen?: (ticket: LinkedTicket) => void;
  onRemove?: (ticket: LinkedTicket, relation: TicketRelation) => void | Promise<void>;
  className?: string;
};

/** Linked tickets grouped by relation. The section header owns the title and the link form. */
function LinkedTickets({ groups, onOpen, onRemove, className }: LinkedTicketsProps) {
  const t = useTranslations("tickets");
  const te = useTranslations("enums");
  const [removingId, setRemovingId] = React.useState<string | null>(null);

  const remove = async (ticket: LinkedTicket, relation: TicketRelation) => {
    if (removingId) return;
    setRemovingId(ticket.id);
    try {
      await onRemove?.(ticket, relation);
    } finally {
      setRemovingId(null);
    }
  };
  // Empty means hidden: the section's inline link form is the way to the first link.
  if (groups.length === 0) return null;
  return (
    <div data-slot="linked-tickets" className={cn("flex flex-col gap-2", className)}>
      {groups.map((group) => (
        <div key={group.relation} className="flex min-w-0 flex-col">
          <span className="px-1 text-[11px] font-medium text-muted-foreground">{te(RELATION_KEYS[group.relation])}</span>
          <SummaryList
            items={group.tickets}
            getKey={(ticket) => ticket.id}
            // Show by exception: an open blocker stays visible even when the group is collapsed.
            keepVisible={(ticket) => group.relation === "is blocked by" && ticket.category !== "done"}
            renderItem={(ticket) => (
              <div className="flex items-start gap-1 sm:items-center">
                <button
                  type="button"
                  disabled={!onOpen}
                  onClick={() => onOpen?.(ticket)}
                  className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 rounded-md px-1 py-1.5 text-left outline-none enabled:hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/30 sm:h-8 sm:flex-nowrap sm:py-0"
                >
                  <TypeDot type={ticket.type} color={ticket.typeColor} label={ticket.typeName} />
                  <TicketKey projectKey={ticket.projectKey} number={ticket.number} className="mr-auto sm:mr-0" />
                  <span className="order-last line-clamp-2 basis-full pl-4 text-sm break-words sm:order-none sm:block sm:min-w-0 sm:flex-1 sm:basis-auto sm:truncate sm:pl-0">
                    {ticket.title}
                  </span>
                  <StatusLozenge category={ticket.category} label={ticket.statusName} />
                </button>
                {onRemove ? (
                  <button
                    type="button"
                    disabled={removingId === ticket.id}
                    aria-busy={removingId === ticket.id || undefined}
                    aria-label={t("removeLinkTo", { key: formatTicketKey(ticket.projectKey, ticket.number) })}
                    onClick={() => void remove(ticket, group.relation)}
                    className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50"
                  >
                    <X className="size-4" />
                  </button>
                ) : null}
              </div>
            )}
          />
        </div>
      ))}
    </div>
  );
}

export { LinkedTickets, RELATION_KEYS };
