"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { ProjectIcon } from "@/components/projects/project-icon";
import { PROJECT_GROUP_LABEL_KEYS, type SidebarItem } from "@/components/shell/nav-items";
import { NavProgress } from "@/components/shell/nav-progress";
import { cn } from "@/lib/utils";

/**
 * Phone-only section menu. The 220px sidebar is hidden under md, so its items (and the starred
 * projects/spaces) live in a dropdown panel under the top bar: the bar shows the current page,
 * and the panel lists the same grouped entries as the desktop sidebar (ungrouped Overview first,
 * then Work / Plan / Team / Insights, with Project settings after them below a divider).
 */
export function MobileNav({
  title,
  items,
  starred = [],
  footer,
  header,
}: {
  title: string;
  items: SidebarItem[];
  starred?: SidebarItem[];
  footer?: React.ReactNode;
  header?: React.ReactNode;
}) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const panelId = React.useId();

  const current = [...items, ...starred].find((item) => item.active);

  // Close after any navigation, and on Escape.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run when the route changes
  React.useEffect(() => {
    setOpen(false);
  }, [pathname]);
  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const icon = (item: SidebarItem) =>
    item.project ? (
      <ProjectIcon {...item.project} className="size-4 shrink-0" />
    ) : item.icon ? (
      <item.icon aria-hidden="true" className="size-4 shrink-0" />
    ) : null;

  const link = (item: SidebarItem) => (
    <Link
      key={item.id}
      href={item.href}
      aria-current={item.active ? "page" : undefined}
      onClick={() => setOpen(false)}
      className={cn(
        "flex h-10 items-center gap-3 rounded-md px-2.5 text-sm transition-colors hover:bg-accent",
        item.active && "bg-primary-subtle font-semibold text-primary-strong hover:bg-primary-subtle",
      )}
    >
      {icon(item)}
      <span className="truncate">{item.label}</span>
      {item.badge ? (
        <span className="ml-auto rounded-full bg-primary-subtle px-1.5 text-[10px] font-semibold text-primary-strong">{item.badge}</span>
      ) : null}
      {item.dot ? <span className="ml-auto size-1.5 rounded-full bg-priority-high" /> : null}
      <NavProgress />
    </Link>
  );

  const groupLabel = (label: string) => <div className="px-2.5 pt-3 pb-1 text-xs text-muted-foreground">{label}</div>;

  return (
    <div className="relative shrink-0 border-b border-border bg-sidebar md:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={title}
        onClick={() => setOpen((value) => !value)}
        className="flex h-10 w-full items-center gap-2 px-4 text-sm font-medium"
      >
        {current ? icon(current) : null}
        <span className="truncate">{current?.label ?? title}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn("ml-auto size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
        />
      </button>
      {open ? (
        <>
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            className="fixed inset-0 z-20 cursor-default bg-transparent"
            onClick={() => setOpen(false)}
          />
          <nav
            id={panelId}
            aria-label={title}
            className="absolute inset-x-2 top-full z-30 mt-1 flex max-h-[75vh] flex-col gap-0.5 overflow-y-auto rounded-xl border border-border bg-sidebar p-2 shadow-lg"
          >
            {header}
            {items.map((item, index) => {
              const group = item.group;
              const startsGroup = group !== undefined && group !== items[index - 1]?.group;
              return (
                <React.Fragment key={item.id}>
                  {startsGroup && group ? groupLabel(t(PROJECT_GROUP_LABEL_KEYS[group])) : null}
                  {item.separated ? <div aria-hidden="true" className="my-1 border-t border-border" /> : null}
                  {link(item)}
                </React.Fragment>
              );
            })}
            {starred.length ? (
              <>
                {groupLabel(t("starred"))}
                {starred.map(link)}
              </>
            ) : null}
            {footer ? <div className="mt-1 flex flex-col gap-0.5 border-t border-border pt-1">{footer}</div> : null}
          </nav>
        </>
      ) : null}
    </div>
  );
}
