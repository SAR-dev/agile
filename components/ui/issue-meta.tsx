import { ChevronDown, ChevronsUp, ChevronUp, Minus } from "lucide-react";
import { cn, formatIssueKey } from "@/lib/utils";

type Priority = "highest" | "high" | "medium" | "low" | "lowest";
type IssueType = "story" | "bug" | "task" | "epic" | "subtask";

const PRIORITY_META: Record<Priority, { label: string; icon: typeof ChevronUp; className: string }> = {
  highest: { label: "Highest", icon: ChevronsUp, className: "text-priority-high" },
  high: { label: "High", icon: ChevronUp, className: "text-priority-high" },
  medium: { label: "Medium", icon: Minus, className: "text-priority-medium" },
  low: { label: "Low", icon: ChevronDown, className: "text-priority-low" },
  lowest: { label: "Lowest", icon: ChevronDown, className: "text-muted-foreground" },
};

const TYPE_META: Record<IssueType, { label: string; className: string }> = {
  story: { label: "Story", className: "bg-type-story" },
  bug: { label: "Bug", className: "bg-type-bug" },
  task: { label: "Task", className: "bg-type-task" },
  epic: { label: "Epic", className: "bg-type-epic" },
  subtask: { label: "Subtask", className: "bg-type-task" },
};

function PriorityIcon({ priority, className }: { priority: Priority; className?: string }) {
  const meta = PRIORITY_META[priority];
  const Icon = meta.icon;
  return (
    <Icon role="img" aria-label={`${meta.label} priority`} className={cn("size-4 shrink-0", meta.className, className)} strokeWidth={2} />
  );
}

/** 8px colored dot. Type is never conveyed by color alone: pair with the key or a tooltip. */
function TypeDot({ type, className }: { type: IssueType; className?: string }) {
  const meta = TYPE_META[type];
  return <span role="img" aria-label={meta.label} className={cn("inline-block size-2 shrink-0 rounded-full", meta.className, className)} />;
}

/** `ENG-42` in mono. Always built through formatIssueKey. */
function IssueKey({ projectKey, number, className }: { projectKey: string; number: number; className?: string }) {
  return (
    <span className={cn("font-mono text-xs whitespace-nowrap text-muted-foreground", className)}>{formatIssueKey(projectKey, number)}</span>
  );
}

export type { IssueType, Priority };
export { IssueKey, PRIORITY_META, PriorityIcon, TYPE_META, TypeDot };
