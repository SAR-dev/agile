"use client";

import { Sparkles } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";
import { SparklesButton } from "./sparkles-button";

const AI_ACTIONS = [
  { id: "summarize", label: "Summarize", result: "Summary drafted from 12 comments." },
  { id: "similar", label: "Similar issues", result: "5 related issues found in this project." },
  { id: "breakdown", label: "Suggest breakdown", result: "4 subtasks suggested." },
] as const;

type AiActionId = (typeof AI_ACTIONS)[number]["id"];

type AiStripProps = {
  onAction?: (id: AiActionId) => void;
  className?: string;
};

/** Thin, bordered bar of AI actions for an issue or page. */
function AiStrip({ onAction, className }: AiStripProps) {
  const [activeId, setActiveId] = React.useState<AiActionId | null>(null);
  const active = AI_ACTIONS.find((action) => action.id === activeId);

  return (
    <fieldset data-slot="ai-strip" className={cn("flex flex-col gap-2 rounded-lg border border-border bg-card px-3 py-2", className)}>
      <legend className="sr-only">AI tools</legend>
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Sparkles className="size-4 text-primary-strong" aria-hidden="true" />
          AI tools
        </span>
        <span className="h-4 w-px bg-border" aria-hidden="true" />
        {AI_ACTIONS.map((action) => (
          <SparklesButton
            key={action.id}
            label={action.label}
            aria-pressed={activeId === action.id}
            className={cn(activeId === action.id && "font-semibold")}
            onClick={() => {
              setActiveId(action.id);
              onAction?.(action.id);
            }}
          />
        ))}
      </div>
      {active ? (
        <p role="status" className="text-xs text-muted-foreground">
          {active.result}
        </p>
      ) : null}
    </fieldset>
  );
}

export type { AiStripProps };
export { AiStrip };
