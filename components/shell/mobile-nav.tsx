"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { ProjectIcon } from "@/components/projects/project-icon";
import { PROJECT_GROUP_LABEL_KEYS, type SidebarItem } from "@/components/shell/nav-items";
import { NavProgress } from "@/components/shell/nav-progress";
import { cn } from "@/lib/utils";

/**
 * Phone-only section tabs. The 220px sidebar is hidden under md, so its items (and the starred
 * projects/spaces) scroll horizontally under the top bar instead of becoming unreachable.
 * Group boundaries become dividers with a screen-reader label.
 */
export function MobileNav({ title, items, starred = [] }: { title: string; items: SidebarItem[]; starred?: SidebarItem[] }) {
  const t = useTranslations("nav");
  const all = [...items, ...starred];
  const listRef = React.useRef<HTMLElement>(null);

  // Keep the current page's tab visible when the strip is wider than the screen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run when the active item changes
  React.useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!active || !listRef.current) return;
    const list = listRef.current;
    list.scrollLeft = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
  }, [all.find((item) => item.active)?.id]);

  return (
    <nav
      ref={listRef}
      aria-label={title}
      className="relative flex h-10 shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-sidebar px-3 md:hidden"
    >
      {all.map((item, index) => {
        const group = item.group;
        const startsGroup = group !== undefined && group !== all[index - 1]?.group;
        const startsFooter = Boolean(item.footer) && !all[index - 1]?.footer;
        return (
          <React.Fragment key={item.id}>
            {startsFooter ? <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-border" /> : null}
            {startsGroup && group ? (
              <>
                <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-border" />
                <span className="sr-only">{t(PROJECT_GROUP_LABEL_KEYS[group])}</span>
              </>
            ) : null}
            <Link
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={cn(
                "flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent",
                item.active && "bg-primary-subtle font-semibold text-primary-strong hover:bg-primary-subtle",
              )}
            >
              {item.project ? (
                <ProjectIcon {...item.project} className="size-4 shrink-0" />
              ) : item.icon ? (
                <item.icon aria-hidden="true" className="size-4 shrink-0" />
              ) : null}
              {item.label}
              {item.badge ? (
                <span className="rounded-full bg-primary-subtle px-1.5 text-[10px] font-semibold text-primary-strong">{item.badge}</span>
              ) : null}
              <NavProgress />
            </Link>
          </React.Fragment>
        );
      })}
    </nav>
  );
}
