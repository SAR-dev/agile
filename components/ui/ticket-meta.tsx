import { ChevronDown, ChevronsUp, ChevronUp, Minus } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn, formatTicketKey } from "@/lib/utils";

type Priority = "highest" | "high" | "medium" | "low" | "lowest";
type TicketType = "story" | "bug" | "task" | "epic" | "subtask";

const PRIORITY_META: Record<Priority, { icon: typeof ChevronUp; className: string }> = {
  highest: { icon: ChevronsUp, className: "text-priority-high" },
  high: { icon: ChevronUp, className: "text-priority-high" },
  medium: { icon: Minus, className: "text-priority-medium" },
  low: { icon: ChevronDown, className: "text-priority-low" },
  lowest: { icon: ChevronDown, className: "text-muted-foreground" },
};

const TYPE_META: Record<TicketType, { className: string }> = {
  story: { className: "bg-type-story" },
  bug: { className: "bg-type-bug" },
  task: { className: "bg-type-task" },
  epic: { className: "bg-type-epic" },
  subtask: { className: "bg-type-task" },
};

function PriorityIcon({ priority, className }: { priority: Priority; className?: string }) {
  const t = useTranslations("enums");
  const tc = useTranslations("common");
  const meta = PRIORITY_META[priority];
  const Icon = meta.icon;
  return (
    <Icon
      role="img"
      aria-label={tc("priorityAria", { priority: t(`priority.${priority}`) })}
      className={cn("size-4 shrink-0", meta.className, className)}
      strokeWidth={2}
    />
  );
}

/** 8px colored dot. Type is never conveyed by color alone: pair with the key or a tooltip. */
function TypeDot({ type, color, label, className }: { type?: string; color?: string; label?: string; className?: string }) {
  const t = useTranslations("enums");
  const token = (color ?? type ?? "task") as TicketType;
  const meta = TYPE_META[token] ?? TYPE_META.task;
  const aria = label ?? (type && type in TYPE_META ? t(`ticketType.${type as TicketType}`) : (type ?? ""));
  return <span role="img" aria-label={aria} className={cn("inline-block size-2 shrink-0 rounded-full", meta.className, className)} />;
}

/** `ENG-42` in mono. Always built through formatTicketKey. */
function TicketKey({ projectKey, number, className }: { projectKey: string; number: number; className?: string }) {
  return (
    <span className={cn("font-mono text-xs whitespace-nowrap text-muted-foreground", className)}>
      {formatTicketKey(projectKey, number)}
    </span>
  );
}

export type { Priority, TicketType };
export { PRIORITY_META, PriorityIcon, TicketKey, TYPE_META, TypeDot };
