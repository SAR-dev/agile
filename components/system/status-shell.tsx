import type { LucideIcon } from "lucide-react";
import type * as React from "react";
import { cn } from "@/lib/utils";

type StatusShellProps = {
  /** value for `data-slot` (kept per page for styling/tests) */
  slot: string;
  icon: LucideIcon;
  /** Small line above the title (status code or badge). */
  eyebrow?: React.ReactNode;
  title: string;
  /** Description node(s) rendered under the title. */
  description?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
};

/**
 * Shared shell for the system status pages (404/403/500/maintenance):
 * icon chip, eyebrow, title, description and caller-provided actions.
 */
function StatusShell({ slot, icon: Icon, eyebrow, title, description, children, className }: StatusShellProps) {
  return (
    <div
      data-slot={slot}
      className={cn(
        "flex min-h-80 flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-border-strong bg-card px-6 py-10 text-center",
        className,
      )}
    >
      <div className="flex size-8 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <Icon className="size-4" aria-hidden="true" />
      </div>
      <div className="flex flex-col gap-1">
        {eyebrow}
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description}
      </div>
      {children}
    </div>
  );
}

export { StatusShell };
