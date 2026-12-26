"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { Lozenge } from "@/components/ui/lozenge";
import { TicketKey, TypeDot } from "@/components/ui/ticket-meta";
import { cn } from "@/lib/utils";

type EpicRowProps = {
  projectKey: string;
  number: number;
  title: string;
  ticketCount?: number;
  points?: number;
  completedPoints?: number;
  /** Wave 0 extension (A1): history is incomplete — marked, never estimated. */
  partialHistory?: boolean;
  children?: ReactNode;
  defaultExpanded?: boolean;
  className?: string;
};

/** Epic summary with progress bar; children reveal on expand. */
function EpicRow({
  projectKey,
  number,
  title,
  ticketCount,
  points,
  completedPoints,
  partialHistory,
  children,
  defaultExpanded,
  className,
}: EpicRowProps) {
  const t = useTranslations("board");
  const tp = useTranslations("sharedUi.partial");
  const [expanded, setExpanded] = useState(defaultExpanded ?? false);
  const total = points ?? 0;
  const done = Math.min(completedPoints ?? 0, total);
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  const Icon = expanded ? ChevronDown : ChevronRight;

  return (
    <div data-slot="epic-row" className={cn("flex flex-col", className)}>
      <div className="flex min-h-8 flex-wrap items-center gap-x-2 px-1 py-1 sm:h-8 sm:flex-nowrap sm:py-0">
        <button
          type="button"
          aria-label={expanded ? t("collapse", { label: title }) : t("expand", { label: title })}
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent"
        >
          <Icon className="size-4" />
        </button>
        <TypeDot type="epic" />
        <TicketKey projectKey={projectKey} number={number} />
        <span className="min-w-0 flex-1 truncate font-medium max-sm:order-last max-sm:basis-full max-sm:pl-8">{title}</span>
        {partialHistory ? <Lozenge className="hidden shrink-0 sm:inline-flex">{tp("partialHistory")}</Lozenge> : null}
        <span className="hidden text-xs whitespace-nowrap text-muted-foreground sm:inline">
          {t("ticketCount", { count: ticketCount ?? 0 })}
        </span>
        <div
          role="progressbar"
          aria-label={t("progressFor", { title })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="hidden h-1.5 w-24 shrink-0 rounded-full bg-rail sm:block"
        >
          <div className="h-full rounded-full bg-status-done-bar" style={{ width: `${percent}%` }} />
        </div>
        <span className="w-9 shrink-0 text-right max-sm:ml-auto text-xs text-muted-foreground">{percent}%</span>
        <span className="w-14 shrink-0 text-right text-xs whitespace-nowrap text-muted-foreground">{t("epicPoints", { done, total })}</span>
      </div>
      {expanded && children ? <div className="ml-5 border-l border-border pl-3">{children}</div> : null}
    </div>
  );
}

export type { EpicRowProps };
export { EpicRow };
