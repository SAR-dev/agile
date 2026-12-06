import type * as React from "react";
import { cn } from "@/lib/utils";

type FieldRowProps = {
  label: string;
  children: React.ReactNode;
  /** When set, the label becomes a real <label> for the control in the value column. */
  htmlFor?: string;
  className?: string;
};

/** Label plus inline-editable value, used in the issue panel's right field column. */
function FieldRow({ label, children, htmlFor, className }: FieldRowProps) {
  const labelClass = "pt-[5px] text-xs text-muted-foreground";
  return (
    <div data-slot="field-row" className={cn("grid grid-cols-[84px_minmax(0,1fr)] gap-2 py-0.5", className)}>
      {htmlFor ? (
        <label htmlFor={htmlFor} className={labelClass}>
          {label}
        </label>
      ) : (
        <span className={labelClass}>{label}</span>
      )}
      <div className="flex min-h-8 min-w-0 items-center gap-1.5">{children}</div>
    </div>
  );
}

export { FieldRow };
