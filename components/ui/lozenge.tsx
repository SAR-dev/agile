"use client";

import { useTranslations } from "next-intl";
import type * as React from "react";
import { useStatusColor } from "@/components/ui/status-colors";
import { cn } from "@/lib/utils";
import type { StatusColor } from "@/lib/workspaces/status-colors";
import { lozengeVariants, STATUS_META, type StatusCategory, type VariantProps } from "./lozenge-variants";

/** Status / label lozenge. Color only carries status; "neutral" is for epics, labels, counts. */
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

export type { StatusCategory, StatusKey } from "./lozenge-variants";
export { Lozenge, lozengeVariants, STATUS_META, StatusLozenge };
