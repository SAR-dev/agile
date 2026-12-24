"use client";

import { CalendarClock } from "lucide-react";
import { useTranslations } from "next-intl";
import { Lozenge } from "@/components/ui/lozenge";
import { TicketKey, TypeDot } from "@/components/ui/ticket-meta";
import { cn } from "@/lib/utils";
import { useStory } from "./motion";

/** Decorative My day sketch for the landing page: a plan with a running timer over a mini team strip. */
/** A plan row starts its timer, then the team strip fills in underneath it. */
export function MyDayGraphic() {
  const t = useTranslations("landing");
  const { ref, step } = useStory(3, 900);
  const running = step >= 1;
  const team = step >= 2;
  return (
    <div ref={ref} aria-hidden="true" className="relative flex flex-col gap-2 overflow-hidden rounded-lg border border-border bg-muted p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium">{t("my-day.demo.planTitle")}</span>
        <span className="text-muted-foreground tabular-nums">{running ? t("my-day.demo.totalRunning") : t("my-day.demo.totalIdle")}</span>
      </div>
      <div className="flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1.5">
        <TypeDot type="story" />
        <TicketKey projectKey="DEMO" number={3} />
        <span className="min-w-0 flex-1 truncate text-xs">{t("sample.handbook")}</span>
        <span
          className={cn(
            "rounded-md border px-1.5 py-0.5 text-[11px] font-medium transition-colors duration-300",
            running ? "border-status-progress-bar bg-status-progress-bg text-status-progress-fg" : "border-border text-muted-foreground",
          )}
        >
          {running ? t("my-day.demo.end") : t("my-day.demo.start")}
        </span>
      </div>
      <div className="flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1.5">
        <TypeDot type="task" />
        <TicketKey projectKey="DEMO" number={12} />
        <span className="min-w-0 flex-1 truncate text-xs">{t("sample.setupGuide")}</span>
        <span className="rounded-md border border-border px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
          {t("my-day.demo.start")}
        </span>
      </div>
      <div className="flex items-center gap-1.5 rounded-md border border-dashed border-border bg-card px-2 py-1.5 text-xs">
        <CalendarClock className="size-3.5 text-primary" />
        <span className="min-w-0 flex-1 truncate">{t("my-day.demo.meeting")}</span>
        <Lozenge tone="neutral">{t("my-day.demo.upcoming")}</Lozenge>
      </div>
      <div className={cn("mt-1 flex flex-col gap-1 transition-opacity duration-300", !team && "opacity-30")}>
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>{t("my-day.demo.teamTitle")}</span>
          <span className="tabular-nums">{team ? t("my-day.demo.covered") : t("my-day.demo.coveredIdle")}</span>
        </div>
        <div className="relative h-6 overflow-hidden rounded-md bg-muted">
          <span className="absolute inset-y-1 left-[28%] w-[18%] rounded-sm bg-primary/80" />
          <span className="absolute inset-y-1 left-[52%] w-[12%] rounded-sm bg-status-progress-bar/80" />
          <span className="absolute inset-y-1 left-[70%] w-[10%] rounded-sm bg-muted-foreground/40" />
          <span className="absolute inset-y-0 left-[60%] w-px bg-destructive" />
        </div>
      </div>
    </div>
  );
}
