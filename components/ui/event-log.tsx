"use client";

import { ChevronDown, ChevronRight, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export type EventLogTone = "info" | "success" | "warning" | "error";

export type EventLogItem = {
  id: string;
  title: string;
  /** Pre-formatted time label, e.g. "12m ago". */
  time?: string;
  statusLabel?: string;
  tone?: EventLogTone;
  detail?: string;
  canRetry?: boolean;
};

type EventLogProps = {
  items?: EventLogItem[];
  loading?: boolean;
  error?: string | null;
  onRetry?: (id: string) => void;
  onRetryAll?: () => void;
  disabled?: boolean;
  className?: string;
};

const TONE_CLASS: Record<EventLogTone, string> = {
  info: "bg-status-progress-bg text-status-progress-fg",
  success: "bg-status-done-bg text-status-done-fg",
  warning: "bg-panel-note-bg text-panel-note-fg",
  error: "bg-danger-subtle text-danger-strong",
};

/** History rows (Wave 0): status lozenge, time, expandable detail, retry. */
function EventLog({ items = [], loading, error, onRetry, onRetryAll, disabled, className }: EventLogProps) {
  const t = useTranslations("sharedUi.eventLog");
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(new Set());

  const toggle = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (loading) {
    return (
      <div data-slot="event-log" aria-busy="true" className={cn("flex flex-col gap-2", className)}>
        <span className="sr-only">{t("loading")}</span>
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner /> {t("loading")}
        </span>
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
        <Skeleton className="h-8 w-2/3" />
      </div>
    );
  }

  if (error) {
    return (
      <div
        data-slot="event-log"
        role="alert"
        className={cn("flex flex-col items-start gap-2 rounded-lg border border-border bg-card p-3", className)}
      >
        <p className="text-sm text-destructive">{error}</p>
        {onRetryAll ? (
          <Button type="button" variant="secondary" size="sm" disabled={disabled} onClick={onRetryAll}>
            <RotateCcw className="size-4" /> {t("retry")}
          </Button>
        ) : null}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div
        data-slot="event-log"
        className={cn(
          "rounded-lg border border-dashed border-border-strong px-3 py-6 text-center text-sm text-muted-foreground",
          className,
        )}
      >
        {t("empty")}
      </div>
    );
  }

  return (
    <ul data-slot="event-log" className={cn("divide-y divide-border rounded-lg border border-border bg-card", className)}>
      {items.map((item) => {
        const isOpen = expanded.has(item.id);
        const ExpandIcon = isOpen ? ChevronDown : ChevronRight;
        return (
          <li key={item.id} className="flex flex-col px-3 py-2">
            <div className="flex items-center gap-2">
              {item.detail ? (
                <button
                  type="button"
                  aria-label={t("details")}
                  aria-expanded={isOpen}
                  disabled={disabled}
                  onClick={() => toggle(item.id)}
                  className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent disabled:opacity-50"
                >
                  <ExpandIcon className="size-4" />
                </button>
              ) : null}
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.title}</span>
              {item.statusLabel ? <Lozenge className={cn("shrink-0", TONE_CLASS[item.tone ?? "info"])}>{item.statusLabel}</Lozenge> : null}
              {item.time ? <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">{item.time}</span> : null}
              {item.canRetry && onRetry ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={disabled}
                  aria-label={t("retry")}
                  onClick={() => onRetry(item.id)}
                >
                  <RotateCcw className="size-4" />
                </Button>
              ) : null}
            </div>
            {isOpen && item.detail ? <p className="mt-1.5 pl-6 text-xs break-words text-muted-foreground">{item.detail}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}

export type { EventLogProps };
export { EventLog };
