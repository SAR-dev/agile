"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { cn } from "@/lib/utils";

/** Default cap for every list that is not a list of people. */
export const SUMMARY_LIST_LIMIT = 3;

type SummaryListProps<T> = {
  items: readonly T[];
  getKey: (item: T) => string;
  /** One row. Used when `renderItems` is not given. */
  renderItem?: (item: T, index: number) => React.ReactNode;
  /** Custom container for the visible items (a chip row, a thumbnail grid). */
  renderItems?: (visible: T[]) => React.ReactNode;
  /** How many items show before the control. */
  limit?: number;
  /** Show by exception: these items stay visible even when the list is collapsed (failing checks, open blockers). */
  keepVisible?: (item: T) => boolean;
  /** `showAll` reads "Show all N"; `more` reads "+N more" (for chip rows). */
  variant?: "showAll" | "more";
  /** Accessible name of the list. */
  label?: string;
  className?: string;
  listClassName?: string;
};

/**
 * The first `limit` items, a `Show all N` / `+N more` control for the rest, and nothing at all when
 * the list is empty. Expansion is local state, so it resets on every visit.
 */
function SummaryList<T>({
  items,
  getKey,
  renderItem,
  renderItems,
  limit = SUMMARY_LIST_LIMIT,
  keepVisible,
  variant = "showAll",
  label,
  className,
  listClassName,
}: SummaryListProps<T>) {
  const t = useTranslations("disclosure");
  const [expanded, setExpanded] = React.useState(false);
  const regionId = React.useId();
  if (items.length === 0) return null;

  const collapsed = items.filter((item, index) => index < limit || keepVisible?.(item));
  const hidden = items.length - collapsed.length;
  const visible = expanded ? [...items] : collapsed;
  const toggleLabel = expanded
    ? t("showFewer")
    : variant === "more"
      ? t("moreCount", { count: hidden })
      : t("showAll", { count: items.length });

  return (
    <div data-slot="summary-list" className={cn("flex min-w-0 flex-col gap-1", className)}>
      <div id={regionId} className="min-w-0">
        {renderItems ? (
          renderItems(visible)
        ) : (
          <ul aria-label={label} className={cn("flex flex-col", listClassName)}>
            {visible.map((item, index) => (
              <li key={getKey(item)}>{renderItem?.(item, index)}</li>
            ))}
          </ul>
        )}
      </div>
      {hidden > 0 || expanded ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={regionId}
          onClick={() => setExpanded((value) => !value)}
          className="inline-flex min-h-6 items-center self-start rounded-md px-1 text-xs font-medium text-primary-strong outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40 pointer-coarse:min-h-11"
        >
          {toggleLabel}
        </button>
      ) : null}
    </div>
  );
}

export type { SummaryListProps };
export { SummaryList };
