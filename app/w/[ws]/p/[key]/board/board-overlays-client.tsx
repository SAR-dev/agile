"use client";

import { useTranslations } from "next-intl";
import { CreateTicketDialog } from "@/components/tickets/create-ticket-dialog";
import { TicketSheet } from "@/components/tickets/ticket-sheet";

type Props = {
  workspaceId: string;
  projectKey: string;
  createStatus: string | null;
  onCloseCreate: () => void;
  selectedKey: string | null;
  onCloseTicket: () => void;
};

/** Create dialog and ticket sheet share the board's selected-ticket URL state. */
export function BoardOverlays({ workspaceId, projectKey, createStatus, onCloseCreate, selectedKey, onCloseTicket }: Props) {
  const t = useTranslations("shell");
  return (
    <>
      <CreateTicketDialog
        workspaceId={workspaceId}
        projectKey={projectKey}
        defaultStatus={createStatus ?? undefined}
        open={createStatus !== null}
        onOpenChange={(open) => {
          if (!open) onCloseCreate();
        }}
        trigger={<button type="button" className="sr-only" aria-label={t("createTicket")} />}
      />
      <TicketSheet
        workspaceId={workspaceId}
        ticketKey={selectedKey}
        open={selectedKey !== null}
        onOpenChange={(open) => {
          if (!open) onCloseTicket();
        }}
      />
    </>
  );
}
