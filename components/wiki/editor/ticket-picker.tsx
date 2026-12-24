"use client";

import { useTranslations } from "next-intl";
import { InlineTicketSearch } from "@/components/tickets/inline-ticket-search";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { LinkableTicket } from "@/lib/tickets/types";
import type { TicketChipData } from "./ticket-node";
import { chipStatusFromCategory } from "./ticket-node-base";

/** Search-and-pick dialog for inserting an ticket chip into the page. */
export function TicketPicker({
  open,
  onOpenChange,
  workspaceId,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  onPick: (chip: TicketChipData) => void;
}) {
  const te = useTranslations("editor");
  const pick = (ticket: LinkableTicket) => {
    onPick({ projectKey: ticket.projectKey, number: ticket.number, title: ticket.title, status: chipStatusFromCategory(ticket.category) });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{te("ticketPickerTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{te("ticketPickerDescription")}</DialogDescription>
        </DialogHeader>
        <InlineTicketSearch workspaceId={workspaceId} autoFocus onPick={pick} />
      </DialogContent>
    </Dialog>
  );
}
