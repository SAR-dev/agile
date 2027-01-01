"use client";

import { useDroppable } from "@dnd-kit/core";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { WipIndicator } from "@/components/board/wip-indicator";
import { Button } from "@/components/ui/button";
import type { StatusCategory } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

const STATUS_BAR: Record<StatusCategory, string> = {
  todo: "border-status-todo-bar",
  doing: "border-status-progress-bar",
  done: "border-status-done-bar",
};

type BoardColumnProps = {
  id: string;
  name: string;
  category: StatusCategory;
  count?: number;
  points?: number;
  /** Wave 0 extension (B9): WIP limit shown in the header; over-limit state when count exceeds it. */
  wipLimit?: number | null;
  children?: React.ReactNode;
  onCreate?: () => void;
  /** The dragged card may not move to this status. */
  blocked?: boolean;
  className?: string;
};

/** Column no taller than the window, with a 3px status stripe, count/points, a scrolling droppable card list and a dashed Create (shown when `onCreate` is given). Wave 0: optional WIP indicator. */
function BoardColumn({ id, name, category, count, points, wipLimit, children, onCreate, blocked, className }: BoardColumnProps) {
  const t = useTranslations("board");
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <section
      data-slot="board-column"
      data-blocked={blocked || undefined}
      className={cn(
        // Window minus the 44px top bar, the banner and whatever the board reserves below; 16rem keeps short screens usable.
        "flex max-h-[max(16rem,calc(100dvh-44px-var(--banner-height,0px)-var(--board-reserve,2.5rem)))] min-w-64 flex-1 flex-col gap-2.5",
        blocked && "opacity-50",
        className,
      )}
    >
      <div className={cn("flex items-center gap-2 border-t-[3px] pt-2 text-xs", STATUS_BAR[category])}>
        <span className="font-semibold">{name}</span>
        {wipLimit != null ? (
          <WipIndicator count={count ?? 0} limit={wipLimit} />
        ) : (
          <span className="text-muted-foreground">{count ?? 0}</span>
        )}
        <div className="flex-1" />
        {blocked ? <span className="text-muted-foreground">{t("moveNotAllowed")}</span> : null}
        <span className="text-muted-foreground">{t("points", { count: points ?? 0 })}</span>
      </div>
      {/* The drop target sits inside the scroller: dnd-kit only auto-scrolls ancestors of what a card is over. */}
      <div
        data-slot="board-column-dropzone"
        className={cn(
          "-m-1 flex min-h-0 flex-1 flex-col overflow-y-auto rounded-lg transition-colors [scrollbar-width:thin]",
          isOver && !blocked && "bg-accent/60",
        )}
      >
        <div ref={setNodeRef} className="flex shrink-0 grow flex-col gap-2.5 p-1">
          {children}
        </div>
      </div>
      {onCreate ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={onCreate}
          className="h-8 justify-center border border-dashed border-border-strong text-muted-foreground"
        >
          {t("create")}
        </Button>
      ) : null}
    </section>
  );
}

export type { BoardColumnProps };
export { BoardColumn };
