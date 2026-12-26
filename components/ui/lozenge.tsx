import { cva, type VariantProps } from "class-variance-authority";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { cn } from "@/lib/utils";

/** Status / label lozenge. Color only carries status; "neutral" is for epics, labels, counts. */
const lozengeVariants = cva(
  "inline-flex h-[18px] items-center gap-1 rounded-full px-2 text-[11px] leading-none font-medium whitespace-nowrap",
  {
    variants: {
      tone: {
        neutral: "bg-secondary text-neutral-strong",
        todo: "bg-status-todo-bg text-status-todo-fg",
        progress: "bg-status-progress-bg text-status-progress-fg",
        done: "bg-status-done-bg text-status-done-fg",
        danger: "bg-danger-subtle text-danger-strong",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

type StatusKey = "todo" | "in_progress" | "done";

/** Reporting bucket of a status; lozenge colours key off this, never the status key. */
export type StatusCategory = "todo" | "doing" | "done";

const STATUS_META: Record<StatusCategory, { tone: "todo" | "progress" | "done"; labelKey: StatusKey }> = {
  todo: { tone: "todo", labelKey: "todo" },
  doing: { tone: "progress", labelKey: "in_progress" },
  done: { tone: "done", labelKey: "done" },
};

function Lozenge({ className, tone, ...props }: React.ComponentProps<"span"> & VariantProps<typeof lozengeVariants>) {
  return <span data-slot="lozenge" className={cn(lozengeVariants({ tone }), className)} {...props} />;
}

function StatusLozenge({ category, label, className }: { category: StatusCategory; label?: string; className?: string }) {
  const t = useTranslations("enums");
  const meta = STATUS_META[category];
  return (
    <Lozenge tone={meta.tone} className={className}>
      {label ?? t(`ticketStatus.${meta.labelKey}`)}
    </Lozenge>
  );
}

export type { StatusKey };
export { Lozenge, lozengeVariants, STATUS_META, StatusLozenge };
