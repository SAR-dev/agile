"use client";

import { MousePointer2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Lozenge } from "@/components/ui/lozenge";
import { PriorityIcon, TicketKey, TypeDot } from "@/components/ui/ticket-meta";
import { cn } from "@/lib/utils";
import { useStory } from "./motion";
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

/**
 * Column each loop drags the top card out of, into the next one. Kept to the left so it stays on screen, and ordered
 * right to left so each drag picks a different card.
 */
const DRAGS = [2, 1, 0] as const;

/** 0 rest, 1 pointer arrives, 2 lift, 3 carry, 4-6 dropped. Moves add up until every drag has played, then reset. */
function dragged(step: number, run: number) {
  const turn = run % DRAGS.length;
  const from = DRAGS[turn] ?? 0;
  const dropped = step >= 4;
  const columns = SPRINT_COLUMNS.map((col) => ({ ...col, cards: [...col.cards] as (typeof col.cards)[number][] }));
  const move = (source: number) => {
    const card = columns[source]?.cards.shift();
    if (card) columns[source + 1]?.cards.unshift(card);
  };
  DRAGS.slice(0, turn).forEach(move);
  const card = columns[from]?.cards[0];
  if (dropped) move(from);
  return { columns, from, held: card?.number, dropped };
}

/** The hero board shows a card being dragged to the next column; visitors can drag sideways to see all six. */
export function BoardPreview() {
  const t = useTranslations("landing");
  const te = useTranslations("enums");
  const { ref, edges, handlers } = useDragScroll();
  const { ref: stage, step, run } = useStory(6, 800);
  const { columns, from, held, dropped } = dragged(step, run);
  const lifted = !dropped && (step === 2 || step === 3);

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
      <div ref={stage} className="relative">
        <section
          ref={ref}
          aria-label={t("preview.boardLabel")}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scroll area must be reachable to scroll it with arrow keys
          tabIndex={0}
          className="cursor-grab overflow-x-auto rounded-lg outline-none select-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-ring/40 active:cursor-grabbing [&::-webkit-scrollbar]:hidden"
          {...handlers}
        >
          <div key={run} aria-hidden="true" className="flex w-max gap-4 pb-2">
            {columns.map((col, column) => (
              <div key={col.status} className={cn("flex w-60 flex-col gap-2.5 border-t-[3px] pt-2", col.bar)}>
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold">
                    {col.status === "testing" || col.status === "ready" ? t(`preview.${col.status}`) : te(`ticketStatus.${col.status}`)}
                  </span>
                  <span className="text-muted-foreground">{col.cards.length}</span>
                </div>
                {step === 3 && column === from + 1 ? (
                  <div className="h-[98px] shrink-0 rounded-lg border-2 border-dashed border-primary bg-primary-subtle" />
                ) : null}
                {col.cards.map((card) => (
                  <div
                    key={card.number}
                    className={cn(
                      "relative flex flex-col gap-2 rounded-lg border border-border bg-card p-3",
                      card.number === held && "transition-[translate,rotate,box-shadow] duration-700 ease-in-out",
                      card.number === held && lifted && "z-10 rotate-2 border-primary shadow-lg",
                      // One column over: w-60 plus gap-4.
                      card.number === held && step === 3 && "translate-x-64",
                    )}
                  >
                    {card.number === held && step >= 1 && step <= 5 ? (
                      <MousePointer2
                        className={cn(
                          "absolute right-8 -bottom-2 size-5 fill-foreground text-card transition-opacity duration-500",
                          step === 5 && "opacity-0",
                        )}
                      />
                    ) : null}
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
