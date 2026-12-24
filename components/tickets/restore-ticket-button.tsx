"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { restoreTicketAction } from "@/app/actions/tickets";
import { Button } from "@/components/ui/button";

/** Trash row action (A12a): restore a soft-deleted ticket and refresh the list. */
export function RestoreTicketButton({ workspaceId, ticketKey }: { workspaceId: string; ticketKey: string }) {
  const t = useTranslations("tickets");
  const terr = useTranslations("errors");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      disabled={busy}
      aria-busy={busy || undefined}
      onClick={async () => {
        setBusy(true);
        try {
          const result = await restoreTicketAction({ workspaceId, key: ticketKey });
          if (!result.ok) {
            toast.error(result.error.message);
            return;
          }
          router.refresh();
        } catch {
          toast.error(terr("unexpected"));
        } finally {
          setBusy(false);
        }
      }}
    >
      {t("restoreTicket")}
    </Button>
  );
}
