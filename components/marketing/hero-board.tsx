"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Lozenge } from "@/components/ui/lozenge";
import { PriorityIcon, TicketKey, TypeDot } from "@/components/ui/ticket-meta";
import { cn } from "@/lib/utils";
import { SPRINT, SPRINT_COLUMNS } from "./sample-sprint";

/** Sideways scrolling by dragging. Touch and trackpads scroll natively; only the mouse needs help. */
function useDragScroll() {
  const ref = React.useRef<HTMLElement>(null);
  const from = React.useRef<{ x: number; left: number } | null>(null);
  const [edges, setEdges] = React.useState({ start: true, end: false });
  const measure = React.useCallback(() => {
    const el = ref.current;
    if (el) setEdges({ start: el.scrollLeft <= 1, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 });
  }, []);
  React.useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);
  const release = () => {
    from.current = null;
  };
  const handlers = {
    onScroll: measure,
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      from.current = { x: event.clientX, left: event.currentTarget.scrollLeft };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      if (from.current) event.currentTarget.scrollLeft = from.current.left - (event.clientX - from.current.x);
    },
    onPointerUp: release,
    onPointerCancel: release,
    onLostPointerCapture: release,
  };
  return { ref, edges, handlers };
}

const FADE = "pointer-events-none absolute inset-y-0 w-12 from-muted to-transparent transition-opacity";

/** The hero sketch never animates by itself; visitors drag it to see the whole six-step workflow. */
export function BoardPreview() {
  const t = useTranslations("landing");
  const te = useTranslations("enums");
  const { ref, edges, handlers } = useDragScroll();

  return (
    <div className="min-w-0 rounded-xl border border-border bg-muted p-3 md:p-4">
      <div aria-hidden="true">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-base font-semibold">{t("preview.sprintName", { number: 4 })}</span>
          <span className="text-xs text-muted-foreground">{t("preview.sprintMeta")}</span>
          <span className="ml-auto text-xs text-muted-foreground">{t("plan.points", SPRINT)}</span>
          <Lozenge tone="progress">{te("sprintState.active")}</Lozenge>
        </div>
        <div className="mt-2.5 mb-3 h-1.5 overflow-hidden rounded-full bg-border">
          <div className="h-full rounded-full bg-primary" style={{ width: `${(SPRINT.done / SPRINT.total) * 100}%` }} />
        </div>
      </div>
      <div className="relative">
        <section
          ref={ref}
          aria-label={t("preview.boardLabel")}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scroll area must be reachable to scroll it with arrow keys
          tabIndex={0}
          className="cursor-grab overflow-x-auto rounded-lg outline-none select-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-ring/40 active:cursor-grabbing [&::-webkit-scrollbar]:hidden"
          {...handlers}
        >
          <div aria-hidden="true" className="flex w-max gap-4">
            {SPRINT_COLUMNS.map((col) => (
              <div key={col.status} className={cn("flex w-60 flex-col gap-2.5 border-t-[3px] pt-2", col.bar)}>
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold">
                    {col.status === "testing" || col.status === "ready" ? t(`preview.${col.status}`) : te(`ticketStatus.${col.status}`)}
                  </span>
                  <span className="text-muted-foreground">{col.cards.length}</span>
                </div>
                {col.cards.map((card) => (
                  <div key={card.number} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
                    <p className="line-clamp-2 min-h-10 text-sm font-medium">{t(`sample.${card.titleKey}`)}</p>
                    <div className="flex items-center gap-2">
                      <TypeDot type={card.type} />
                      <TicketKey projectKey="DEMO" number={card.number} />
                      {card.blocked ? <Lozenge tone="danger">{t("preview.blocked")}</Lozenge> : null}
                      <span className="ml-auto flex items-center gap-2">
                        <PriorityIcon priority={card.priority} />
                        <Lozenge>{card.points}</Lozenge>
                        <UserAvatar name={card.assignee} />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
        <div className={cn(FADE, "left-0 bg-linear-to-r", edges.start && "opacity-0")} />
        <div className={cn(FADE, "right-0 bg-linear-to-l", edges.end && "opacity-0")} />
      </div>
    </div>
  );
}
