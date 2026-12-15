"use client";

import Link from "next/link";
import * as React from "react";
import { ProjectIcon } from "@/components/projects/project-icon";
import type { SidebarItem } from "@/components/shell/nav-items";
import { NavProgress } from "@/components/shell/nav-progress";
import { cn } from "@/lib/utils";

/**
 * Phone-only section tabs. The 220px sidebar is hidden under md, so its items (and the starred
 * projects/spaces) scroll horizontally under the top bar instead of becoming unreachable.
 */
export function MobileNav({ title, items, starred = [] }: { title: string; items: SidebarItem[]; starred?: SidebarItem[] }) {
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
      {all.map((item) => (
        <Link
          key={item.id}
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
          <NavProgress />
        </Link>
      ))}
    </nav>
  );
}
