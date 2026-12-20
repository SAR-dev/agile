"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type EditableValueProps = {
  /** What is being edited, for the accessible name: "Assignee". The button reads "Edit Assignee". */
  label: string;
  /** The read display: plain text, a chip, a lozenge. */
  display: React.ReactNode;
  /** The editor. A function receives `close` so a picker can return to read mode when it saves. */
  children: React.ReactNode | ((api: { close: () => void }) => React.ReactNode);
  /** Readers without edit rights get the plain display and no control. */
  readOnly?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "center" | "end";
  className?: string;
  contentClassName?: string;
};

/**
 * A value that reads as text. A pencil shows on hover and focus (always on touch), and the value
 * opens its editor in a popover. Escape or saving returns to read mode and focus to the value.
 */
function EditableValue({
  label,
  display,
  children,
  readOnly,
  open,
  onOpenChange,
  align = "start",
  className,
  contentClassName,
}: EditableValueProps) {
  const t = useTranslations("disclosure");
  const [innerOpen, setInnerOpen] = React.useState(false);
  const controlled = open !== undefined;
  const isOpen = controlled ? open : innerOpen;
  const setOpen = (next: boolean) => {
    if (!controlled) setInnerOpen(next);
    onOpenChange?.(next);
  };
  if (readOnly) {
    return (
      <div data-slot="editable-value" className={cn("min-w-0 text-sm", className)}>
        {display}
      </div>
    );
  }
  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-slot="editable-value"
          aria-label={t("editNamed", { label })}
          className={cn(
            "group -mx-1.5 inline-flex min-h-7 min-w-0 max-w-full items-center gap-1.5 rounded-md px-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 pointer-coarse:min-h-11",
            className,
          )}
        >
          <span className="min-w-0 flex-1">{display}</span>
          <Pencil
            aria-hidden="true"
            className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100"
          />
        </button>
      </PopoverTrigger>
      <PopoverContent align={align} className={contentClassName}>
        {typeof children === "function" ? children({ close: () => setOpen(false) }) : children}
      </PopoverContent>
    </Popover>
  );
}

export type { EditableValueProps };
export { EditableValue };
