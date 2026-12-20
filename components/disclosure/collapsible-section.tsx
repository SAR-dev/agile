"use client";

import { ChevronRight, type LucideIcon } from "lucide-react";
import { Collapsible } from "radix-ui";
import * as React from "react";
import { cn } from "@/lib/utils";

type CollapsibleSectionProps = {
  icon?: LucideIcon;
  title: string;
  /** Shown next to the title when there is something to count. */
  count?: number;
  /** One-line preview while folded. */
  summary?: React.ReactNode;
  /** Open from the start, and opens itself the first time values appear. */
  hasValues?: boolean;
  /**
   * Opens a folded section each time this turns true (for example while files are being dropped on the page),
   * even when the section already had values. It never closes the section.
   */
  openWhen?: boolean;
  defaultOpen?: boolean;
  /** The viewer may add here; an empty section with no add right is hidden entirely. */
  canEdit?: boolean;
  /** Right-aligned header content (key state, total…). */
  meta?: React.ReactNode;
  /** Notified whenever the section opens or folds (including the automatic open). */
  onOpenChange?: (open: boolean) => void;
  /**
   * The body. A function receives the current open state, so a body that is kept mounted while folded
   * can hold back work (a first search, a fetch) until the person actually opens the section.
   */
  children: React.ReactNode | ((open: boolean) => React.ReactNode);
  className?: string;
  bodyClassName?: string;
};

/**
 * One section of a details list, folded by default. The header is the only tap
 * target; the body stays mounted while folded (`forceMount` + `hidden`) so a
 * half-typed form is never lost. It opens when values appear, and never closes
 * itself afterwards - the person can fold it by hand. Nothing is persisted.
 */
export function CollapsibleSection({
  icon: Icon,
  title,
  count,
  summary,
  hasValues = false,
  openWhen = false,
  defaultOpen = false,
  canEdit = true,
  meta,
  onOpenChange,
  children,
  className,
  bodyClassName,
}: CollapsibleSectionProps) {
  const bodyId = React.useId();
  const [open, setOpenState] = React.useState(hasValues || defaultOpen);
  const setOpen = React.useCallback(
    (next: boolean) => {
      setOpenState(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );
  const hadValues = React.useRef(hasValues);
  const hadOpenWhen = React.useRef(openWhen);
  React.useEffect(() => {
    if ((hasValues && !hadValues.current) || (openWhen && !hadOpenWhen.current)) setOpen(true);
    hadValues.current = hasValues;
    hadOpenWhen.current = openWhen;
  }, [hasValues, openWhen, setOpen]);

  if (!hasValues && !canEdit) return null;

  return (
    <Collapsible.Root open={open} onOpenChange={setOpen} asChild>
      <div data-slot="collapsible-section" className={cn("min-w-0", className)}>
        <Collapsible.Trigger asChild>
          <button
            type="button"
            aria-controls={bodyId}
            className="flex min-h-10 w-full items-center gap-2 px-1 text-left outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring/40 pointer-coarse:min-h-11"
          >
            <ChevronRight
              aria-hidden="true"
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
                open && "rotate-90",
              )}
            />
            {Icon ? <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /> : null}
            <span className="shrink-0 text-sm font-medium">{title}</span>
            {count !== undefined && count > 0 ? <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{count}</span> : null}
            {!open && summary ? <span className="min-w-0 truncate text-xs text-muted-foreground">{summary}</span> : null}
            <span className="flex-1" />
            {meta ? <span className="shrink-0 text-xs text-muted-foreground">{meta}</span> : null}
          </button>
        </Collapsible.Trigger>
        <Collapsible.Content id={bodyId} forceMount hidden={!open} className={cn("min-w-0 px-1 pt-1 pb-3", bodyClassName)}>
          {typeof children === "function" ? children(open) : children}
        </Collapsible.Content>
      </div>
    </Collapsible.Root>
  );
}

/** The sections as one divided list - the compact details-block look. */
export function CollapsibleSectionGroup({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex flex-col divide-y divide-border border-y border-border empty:hidden", className)}>{children}</div>;
}
