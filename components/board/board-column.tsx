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
  className?: string;
};

/** Column with a 3px status stripe, count/points, droppable card list and a dashed Create (shown when `onCreate` is given). Wave 0: optional WIP indicator. */
function BoardColumn({ id, name, category, count, points, wipLimit, children, onCreate, className }: BoardColumnProps) {
  const t = useTranslations("board");
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <section data-slot="board-column" className={cn("flex min-w-64 flex-1 flex-col gap-2.5", className)}>
      <div className={cn("flex items-center gap-2 border-t-[3px] pt-2 text-xs", STATUS_BAR[category])}>
        <span className="font-semibold">{name}</span>
        {wipLimit != null ? (
          <WipIndicator count={count ?? 0} limit={wipLimit} />
        ) : (
          <span className="text-muted-foreground">{count ?? 0}</span>
        )}
        <div className="flex-1" />
        <span className="text-muted-foreground">{t("points", { count: points ?? 0 })}</span>
      </div>
      <div
        ref={setNodeRef}
        data-slot="board-column-dropzone"
        className={cn("-m-1 flex flex-1 flex-col gap-2.5 rounded-lg p-1 transition-colors", isOver && "bg-accent/60")}
      >
        {children}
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
