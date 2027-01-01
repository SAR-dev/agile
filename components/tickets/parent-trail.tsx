"use client";

import { Pencil } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { updateTicketAction } from "@/app/actions/tickets";
import { ParentPicker } from "@/components/tickets/pickers/entity-pickers";
import type { ParentOption } from "@/components/tickets/pickers/types";
import { useTicketRefresh } from "@/components/tickets/ticket-refresh";
import { Button } from "@/components/ui/button";
import { TypeDot } from "@/components/ui/ticket-meta";
import { Tooltip } from "@/components/ui/tooltip";
import { formatTicketKey } from "@/lib/utils";

type ParentTrailProps = {
  ws: string;
  workspaceId: string;
  ticketKey: string;
  parentKey: string;
  parents: ParentOption[];
  /** Readers without edit rights get the link alone. */
  canEdit?: boolean;
};

/** `● PARENT-1 ✎ /` before the ticket's own key: the parent's type, its title on hover, and a way to change it. */
export function ParentTrail({ ws, workspaceId, ticketKey, parentKey, parents, canEdit = false }: ParentTrailProps) {
  const t = useTranslations("tickets");
  const terr = useTranslations("errors");
  const refresh = useTicketRefresh();
  const [busy, setBusy] = useState(false);
  const parent = parents.find((option) => formatTicketKey(option.projectKey, option.number) === parentKey);

  const change = async (parentId: string) => {
    if (busy || parentId === (parent?.id ?? "")) return;
    setBusy(true);
    try {
      const result = await updateTicketAction({ workspaceId, key: ticketKey, parentId: parentId || null });
      if (!result.ok) toast.error(result.error.message);
      else refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBusy(false);
    }
  };

  const link = (
    <Link href={`/w/${ws}/tickets/${parentKey}`} className="hover:text-foreground hover:underline">
      {parentKey}
    </Link>
  );

  return (
    <span className="group flex items-center gap-1.5 font-mono text-muted-foreground">
      {parent?.type ? <TypeDot type={parent.type} color={parent.typeColor} label={parent.typeName} /> : null}
      {parent ? <Tooltip label={parent.title}>{link}</Tooltip> : link}
      {canEdit ? (
        <ParentPicker
          parents={parents}
          value={parent?.id ?? ""}
          onValueChange={(value) => void change(value)}
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={busy}
              aria-busy={busy || undefined}
              aria-label={t("changeParent")}
              className="size-6 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:opacity-100"
            >
              <Pencil className="size-3" aria-hidden="true" />
            </Button>
          }
        />
      ) : null}
      <span aria-hidden="true">/</span>
    </span>
  );
}
