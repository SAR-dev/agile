"use client";

import Link from "next/link";
import * as React from "react";
import type { SidebarItem } from "@/components/shell/app-shell";
import { NavProgress } from "@/components/shell/nav-progress";
import { cn } from "@/lib/utils";

/**
 * Phone-only section tabs. The 220px sidebar is hidden under md, so its items scroll
 * horizontally under the top bar instead of becoming unreachable.
 */
export function MobileNav({ title, items }: { title: string; items: SidebarItem[] }) {
  const listRef = React.useRef<HTMLElement>(null);

  // Keep the current page's tab visible when the strip is wider than the screen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run when the active item changes
  React.useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!active || !listRef.current) return;
    const list = listRef.current;
    list.scrollLeft = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
  }, [items.find((item) => item.active)?.id]);

  return (
    <nav
      ref={listRef}
      aria-label={title}
      className="relative flex h-10 shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-sidebar px-3 md:hidden"
    >
      {items.map((item) => (
        <Link
          key={item.id}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          className={cn(
            "flex h-7 shrink-0 items-center rounded-md px-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent",
            item.active && "bg-primary-subtle font-semibold text-primary-strong hover:bg-primary-subtle",
          )}
        >
          {item.label}
          <NavProgress />
        </Link>
      ))}
    </nav>
  );
}
