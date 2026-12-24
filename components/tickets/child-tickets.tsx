"use client";

import { SummaryList } from "@/components/disclosure/summary-list";
import { UserAvatar } from "@/components/ui/avatar";
import { type StatusCategory, StatusLozenge } from "@/components/ui/lozenge";
import { TicketKey, TypeDot } from "@/components/ui/ticket-meta";
import { cn } from "@/lib/utils";
import type { TicketPerson } from "./pickers/types";

export type ChildTicket = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  status: string;
  statusName: string;
  category: StatusCategory;
  type: string;
  typeName: string;
  typeColor: string;
  points?: number;
  assignee?: TicketPerson;
};

type ChildTicketsProps = {
  tickets: ChildTicket[];
  onOpen?: (ticket: ChildTicket) => void;
  className?: string;
};

/** Child ticket list with a done/total progress bar. The section header owns the title and the create form. */
function ChildTickets({ tickets, onOpen, className }: ChildTicketsProps) {
  // Empty means hidden: the section's inline create row is the way to the first child.
  if (tickets.length === 0) return null;
  return (
    <div data-slot="child-tickets" className={cn("flex flex-col gap-2", className)}>
      <SummaryList
        items={tickets}
        getKey={(ticket) => ticket.id}
        renderItem={(ticket) => (
          <button
            type="button"
            onClick={() => onOpen?.(ticket)}
            className="flex flex-wrap w-full items-center gap-x-2 gap-y-1 py-2 sm:h-8 sm:flex-nowrap sm:py-0 rounded-md px-1 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30"
          >
            <TypeDot type={ticket.type} color={ticket.typeColor} label={ticket.typeName} />
            <TicketKey projectKey={ticket.projectKey} number={ticket.number} className="mr-auto sm:mr-0" />
            <span className="order-last line-clamp-2 basis-full break-words pl-4 sm:pl-0 sm:order-none sm:block sm:min-w-0 sm:flex-1 sm:basis-auto sm:truncate text-sm">
              {ticket.title}
            </span>
            <StatusLozenge category={ticket.category} label={ticket.statusName} />
            {ticket.points !== undefined ? <span className="font-mono text-xs text-muted-foreground">{ticket.points}</span> : null}
            {ticket.assignee ? (
              <UserAvatar id={ticket.assignee.id} name={ticket.assignee.name} src={ticket.assignee.avatarUrl} className="size-5" />
            ) : null}
          </button>
        )}
      />
    </div>
  );
}

export { ChildTickets };
