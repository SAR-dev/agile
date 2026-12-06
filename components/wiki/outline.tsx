"use client";

import { ListTree } from "lucide-react";
import { cn } from "@/lib/utils";

export type OutlineItem = { id: string; title: string; level: number };

type OutlineProps = {
  items: OutlineItem[];
  activeId?: string;
  onSelect?: (id: string) => void;
  className?: string;
};

export function Outline({ items, activeId, onSelect, className }: OutlineProps) {
  return (
    <nav data-slot="outline" aria-label="On this page" className={cn("flex flex-col gap-2", className)}>
      <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        <ListTree className="size-4" /> On this page
      </p>
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => {
          const isActive = item.id === activeId;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onSelect?.(item.id)}
                aria-current={isActive ? "location" : undefined}
                className={cn(
                  "flex h-7 w-full items-center rounded-md px-2 text-left text-sm transition-colors hover:bg-accent",
                  isActive ? "bg-primary-subtle font-medium text-primary-strong" : "text-muted-foreground",
                )}
                style={{ paddingLeft: 8 + (item.level - 1) * 12 }}
              >
                <span className="truncate">{item.title}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
