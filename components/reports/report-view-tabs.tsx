import Link from "next/link";
import type { SidebarItem } from "@/components/shell/nav-items";
import { cn } from "@/lib/utils";

/**
 * The report views as underline tabs. They are links, not buttons, so each view
 * has its own URL; the row scrolls sideways on narrow screens.
 */
export function ReportViewTabs({ label, items }: { label: string; items: SidebarItem[] }) {
  return (
    <nav aria-label={label} className="overflow-x-auto border-b border-border" data-slot="report-view-tabs">
      <ul className="flex w-max gap-4">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={cn(
                "flex h-8 items-center whitespace-nowrap border-b-2 px-0.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/30",
                item.active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
