"use client";

import { FileText, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";

type CitedSource = {
  id: string;
  label: string;
  kind?: "issue" | "page" | "comment";
};

type CitedSourceChipsProps = {
  sources: CitedSource[];
  onSelect?: (id: string) => void;
  className?: string;
};

/** Numbered source chips shown under an Ask answer. */
function CitedSourceChips({ sources, onSelect, className }: CitedSourceChipsProps) {
  return (
    <div data-slot="cited-source-chips" className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <span className="text-xs font-medium text-muted-foreground">Sources</span>
      {sources.map((source, index) => {
        const Icon = source.kind === "comment" ? MessageSquare : FileText;
        return (
          <button
            key={source.id}
            data-slot="cited-source-chip"
            type="button"
            title={source.label}
            onClick={() => onSelect?.(source.id)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2 text-xs text-foreground transition-colors hover:bg-accent"
          >
            <span className="rounded-md bg-primary-subtle px-1 font-mono text-[11px] text-primary-strong">{index + 1}</span>
            <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
            <span className="max-w-40 truncate">{source.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export type { CitedSource, CitedSourceChipsProps };
export { CitedSourceChips };
