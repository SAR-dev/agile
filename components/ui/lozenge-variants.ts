import { cva, type VariantProps } from "class-variance-authority";

/** Status / label lozenge classes. Server-safe: no client hooks here. */
const lozengeVariants = cva(
  "inline-flex h-[18px] items-center gap-1 rounded-full px-2 text-[11px] leading-none font-medium whitespace-nowrap",
  {
    variants: {
      tone: {
        neutral: "bg-secondary text-neutral-strong",
        todo: "bg-status-todo-bg text-status-todo-fg",
        progress: "bg-status-progress-bg text-status-progress-fg",
        done: "bg-status-done-bg text-status-done-fg",
        amber: "bg-status-amber-bg text-status-amber-fg",
        red: "bg-status-red-bg text-status-red-fg",
        purple: "bg-status-purple-bg text-status-purple-fg",
        pink: "bg-status-pink-bg text-status-pink-fg",
        danger: "bg-danger-subtle text-danger-strong",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

type StatusKey = "todo" | "in_progress" | "done";
type StatusCategory = "todo" | "doing" | "done";

/** Reporting bucket of a status; it sets the colour when the status has none of its own. */
const STATUS_META: Record<StatusCategory, { labelKey: StatusKey }> = {
  todo: { labelKey: "todo" },
  doing: { labelKey: "in_progress" },
  done: { labelKey: "done" },
};

export type { StatusCategory, StatusKey, VariantProps };
export { lozengeVariants, STATUS_META };
