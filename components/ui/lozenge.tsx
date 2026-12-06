import { cva, type VariantProps } from "class-variance-authority";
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
        ai: "bg-muted text-muted-foreground",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

type StatusKey = "todo" | "in_progress" | "done";

const STATUS_META: Record<StatusKey, { label: string; tone: "todo" | "progress" | "done" }> = {
  todo: { label: "To do", tone: "todo" },
  in_progress: { label: "In progress", tone: "progress" },
  done: { label: "Done", tone: "done" },
};

function Lozenge({ className, tone, ...props }: React.ComponentProps<"span"> & VariantProps<typeof lozengeVariants>) {
  return <span data-slot="lozenge" className={cn(lozengeVariants({ tone }), className)} {...props} />;
}

function StatusLozenge({ status, className }: { status: StatusKey; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <Lozenge tone={meta.tone} className={className}>
      {meta.label}
    </Lozenge>
  );
}

/** Marks unaccepted AI-generated text. */
function AiDraftLozenge({ className }: { className?: string }) {
  return (
    <Lozenge tone="ai" className={className}>
      AI draft
    </Lozenge>
  );
}

export type { StatusKey };
export { AiDraftLozenge, Lozenge, lozengeVariants, STATUS_META, StatusLozenge };
