"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { type LinkableTicket, LinkTicketForm } from "./link-ticket-form";
import type { TicketRelation } from "./linked-tickets";

export type { LinkableTicket } from "./link-ticket-form";

type LinkTicketDialogProps = {
  children?: React.ReactNode;
  workspaceId?: string;
  tickets?: LinkableTicket[];
  /** When provided, results come from this search (debounced) instead of filtering `tickets`. */
  searchTickets?: (query: string) => Promise<LinkableTicket[]>;
  /** Return false to keep the dialog open after a failed link. */
  onLink?: (ticket: LinkableTicket, relation: TicketRelation) => boolean | undefined | Promise<boolean | undefined>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

/**
 * The link-ticket dialog: a thin shell around `LinkTicketForm`, which the ticket
 * page also renders inline.
 */
function LinkTicketDialog({
  children,
  workspaceId,
  tickets = [],
  searchTickets,
  onLink,
  open,
  onOpenChange,
  className,
}: LinkTicketDialogProps) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const t = useTranslations("tickets");
  const isOpen = open ?? internalOpen;
  const changeOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  return (
    <Dialog open={isOpen} onOpenChange={changeOpen}>
      {children ? <DialogTrigger asChild>{children}</DialogTrigger> : null}
      <DialogContent data-slot="link-ticket-dialog" className={cn("sm:max-w-lg", className)}>
        <DialogHeader>
          <DialogTitle>{t("linkTicket")}</DialogTitle>
          <DialogDescription>{t("linkTicketDescription")}</DialogDescription>
        </DialogHeader>
        <LinkTicketForm
          workspaceId={workspaceId}
          tickets={tickets}
          searchTickets={searchTickets}
          onLink={onLink}
          onDone={() => changeOpen(false)}
          onCancel={() => changeOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

export { LinkTicketDialog };
