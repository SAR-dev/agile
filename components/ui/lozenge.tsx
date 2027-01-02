import { cva, type VariantProps } from "class-variance-authority";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { useStatusColor } from "@/components/ui/status-colors";
import { cn } from "@/lib/utils";
import type { StatusColor } from "@/lib/workspaces/status-colors";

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

/** Reporting bucket of a status; it sets the colour when the status has none of its own. */
export type StatusCategory = "todo" | "doing" | "done";

const STATUS_META: Record<StatusCategory, { labelKey: StatusKey }> = {
  todo: { labelKey: "todo" },
  doing: { labelKey: "in_progress" },
  done: { labelKey: "done" },
};

function Lozenge({ className, tone, ...props }: React.ComponentProps<"span"> & VariantProps<typeof lozengeVariants>) {
  return <span data-slot="lozenge" className={cn(lozengeVariants({ tone }), className)} {...props} />;
}

function StatusLozenge({
  category,
  label,
  color,
  className,
}: {
  category: StatusCategory;
  label?: string;
  /** Overrides the workspace lookup, for a status being edited. */
  color?: StatusColor;
  className?: string;
}) {
  const colorFor = useStatusColor();
  const t = useTranslations("enums");
  const meta = STATUS_META[category];
  return (
    <Lozenge tone={color ?? colorFor(category, label)} className={className}>
      {label ?? t(`ticketStatus.${meta.labelKey}`)}
    </Lozenge>
  );
}

export type { StatusKey };
export { Lozenge, lozengeVariants, STATUS_META, StatusLozenge };
