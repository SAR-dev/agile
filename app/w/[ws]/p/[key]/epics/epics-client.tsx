"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { CreateTicketDialog } from "@/components/tickets/create-ticket-dialog";
import { Button } from "@/components/ui/button";

/** Create an epic from the epics page: the dialog is pinned to type `epic`. */
export function CreateEpicButton({ workspaceId, projectKey }: { workspaceId: string; projectKey: string }) {
  const t = useTranslations("epics");
  return (
    <CreateTicketDialog
      workspaceId={workspaceId}
      projectKey={projectKey}
      defaultType="epic"
      trigger={
        <Button type="button">
          <Plus className="size-4" /> {t("createEpic")}
        </Button>
      }
    />
  );
}
