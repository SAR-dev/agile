"use client";

import Link from "next/link";
import type { ParentOption } from "@/components/tickets/pickers/types";
import { TypeDot } from "@/components/ui/ticket-meta";
import { Tooltip } from "@/components/ui/tooltip";
import { formatTicketKey } from "@/lib/utils";

type ParentTrailProps = {
  ws: string;
  ticketKey: string;
  parentKey: string;
  parents: ParentOption[];
};

const KEY_LINK = "font-mono text-xs whitespace-nowrap text-muted-foreground hover:text-foreground hover:underline";

/** `● PARENT-1 / ENG-42`: the parent's type and title on hover, then the ticket's own key; both clickable. */
export function ParentTrail({ ws, ticketKey, parentKey, parents }: ParentTrailProps) {
  const parent = parents.find((option) => formatTicketKey(option.projectKey, option.number) === parentKey);
  const parentLink = (
    <Link href={`/w/${ws}/tickets/${parentKey}`} className={KEY_LINK}>
      {parentKey}
    </Link>
  );
  return (
    <span className="flex items-center gap-1.5">
      {parent?.type ? <TypeDot type={parent.type} color={parent.typeColor} label={parent.typeName} /> : null}
      {parent ? <Tooltip label={parent.title}>{parentLink}</Tooltip> : parentLink}
      <span aria-hidden="true" className="text-muted-foreground">
        /
      </span>
      <Link href={`/w/${ws}/tickets/${ticketKey}`} className={KEY_LINK}>
        {ticketKey}
      </Link>
    </span>
  );
}
