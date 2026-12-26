"use client";

import { CircleAlert, CircleCheck, MessageSquare } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Lozenge } from "@/components/ui/lozenge";
import { TicketKey, TypeDot } from "@/components/ui/ticket-meta";
import { cn } from "@/lib/utils";

/**
 * Shared pieces of the landing story scenes. Every scene plays problem, action, result, as a pure function of
 * `step`, so `useStory` can loop it and reduced motion can show the finished state. Things that appear are
 * faded in rather than mounted, so a scene keeps its height and the page does not move.
 */
export type Scene = (props: { step: number }) => React.ReactNode;

export const BOX = "rounded-md border border-border bg-card px-3 py-2 text-xs";
export const MOVE = "transition-all duration-700 ease-in-out";
export const PEOPLE = ["Aiko Tanaka", "Sam Lee", "Priya Nair"] as const;
export const show = (on: boolean) => cn(MOVE, on ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0");

export function Ticket({ number, title, type = "story" }: { number: number; title: string; type?: "story" | "task" | "bug" }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <TypeDot type={type} />
      <TicketKey projectKey="DEMO" number={number} />
      <span className="truncate">{title}</span>
    </span>
  );
}

export function Status({ at }: { at: number }) {
  const te = useTranslations("enums");
  const [tone, key] = (
    [
      ["todo", "todo"],
      ["progress", "in_progress"],
      ["done", "done"],
    ] as const
  )[at] ?? ["done", "done"];
  return <Lozenge tone={tone}>{te(`ticketStatus.${key}`)}</Lozenge>;
}

/** Two states in one cell: the second cross-fades over the first without changing the height. */
export function Swap({ on, from, to, className }: { on: boolean; from: React.ReactNode; to: React.ReactNode; className?: string }) {
  return (
    <div className={cn("grid", className)}>
      <div className={cn(MOVE, "col-start-1 row-start-1 min-w-0", on && "invisible opacity-0")}>{from}</div>
      <div className={cn(MOVE, "col-start-1 row-start-1 min-w-0", !on && "invisible opacity-0")}>{to}</div>
    </div>
  );
}

/** The line that names the problem, then the result. Icon and words carry it, not only the colour. */
export function Verdict({ solved, problem, result }: { solved: boolean; problem: string; result: string }) {
  const line = "flex h-full items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold";
  return (
    <Swap
      on={solved}
      className="shrink-0"
      from={
        <div className={cn(line, "bg-danger-subtle text-danger-strong")}>
          <CircleAlert className="size-4 shrink-0" />
          {problem}
        </div>
      }
      to={
        <div className={cn(line, "bg-status-done-bg text-status-done-fg")}>
          <CircleCheck className="size-4 shrink-0" />
          {result}
        </div>
      }
    />
  );
}

/** A chat message from a teammate. */
export function Chat({ who, text, className }: { who: number; text: string; className?: string }) {
  return (
    <div className={cn(BOX, MOVE, "flex items-center gap-2 rounded-bl-none", className)}>
      <UserAvatar name={PEOPLE[who] ?? ""} />
      <span className="min-w-0 flex-1">{text}</span>
      <MessageSquare className="size-3.5 shrink-0 text-muted-foreground" />
    </div>
  );
}
