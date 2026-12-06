"use client";

import { RotateCcw, Sparkles } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type StreamingTextProps = {
  text: string;
  speedMs?: number;
  initialDelayMs?: number;
  className?: string;
};

type Phase = "waiting" | "streaming" | "done";

/** Demo-only streaming: reveals local text a few characters at a time with a caret. */
function StreamingText({ text, speedMs = 18, initialDelayMs = 600, className }: StreamingTextProps) {
  const [answer, setAnswer] = React.useState(text);
  const [count, setCount] = React.useState(0);
  const [phase, setPhase] = React.useState<Phase>("waiting");

  React.useEffect(() => {
    setAnswer(text);
    setCount(0);
    setPhase("waiting");
  }, [text]);

  React.useEffect(() => {
    if (phase === "waiting") {
      const timer = setTimeout(() => setPhase("streaming"), initialDelayMs);
      return () => clearTimeout(timer);
    }
    if (phase === "streaming") {
      if (count >= answer.length) {
        setPhase("done");
        return;
      }
      const timer = setTimeout(() => setCount((current) => Math.min(current + 2, answer.length)), speedMs);
      return () => clearTimeout(timer);
    }
  }, [phase, count, answer.length, speedMs, initialDelayMs]);

  const replay = () => {
    setCount(0);
    setPhase("waiting");
  };

  return (
    <div
      data-slot="streaming-text"
      aria-live="polite"
      aria-busy={phase !== "done"}
      className={cn("flex flex-col gap-2 rounded-lg border border-border bg-card p-3", className)}
    >
      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Sparkles className="size-4 text-primary-strong" aria-hidden="true" />
        {phase === "done" ? "Answer" : phase === "waiting" ? "Thinking…" : "Writing answer"}
      </span>
      {phase === "waiting" ? (
        <div role="status" aria-label="Loading answer" className="flex flex-col gap-1.5">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      ) : (
        <p className="whitespace-pre-wrap text-sm text-foreground">
          {answer.slice(0, count)}
          {phase === "streaming" ? (
            <span className="ml-0.5 inline-block h-4 w-px animate-pulse bg-primary align-middle" aria-hidden="true" />
          ) : null}
        </p>
      )}
      {phase === "done" ? (
        <div className="flex justify-end">
          <Button variant="link" onClick={replay}>
            <RotateCcw className="size-4" aria-hidden="true" />
            Replay
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export type { StreamingTextProps };
export { StreamingText };
