"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { sidebarFor } from "@/components/shell/nav-items";
import { projectKeyFromPath, sectionFromPath } from "@/components/shell/shell-nav";
import { RowSkeleton } from "@/components/system/skeleton-variants";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const RAIL_ITEMS = ["a", "b", "c", "d", "e", "f", "g"];
const SIDEBAR_ITEMS = ["a", "b", "c", "d", "e", "f"];

/** Which columns the real shell draws at a path (see `WorkspaceShell`). */
function frameFor(pathname: string) {
  const section = sectionFromPath(pathname);
  const sidebar = sidebarFor({
    t: (key: string) => key,
    workspace: { slug: "", name: "", initials: "" },
    section,
    projectKey: projectKeyFromPath(pathname),
    settingsItem: "",
    adminPage: "overview",
  });
  return { rail: section !== "admin" && section !== "feedback", sidebar: sidebar !== null, admin: section === "admin" };
}

/** The widths this browser remembers for the rail and sidebar, so the placeholders match the shell that follows. */
function useSavedWidths(admin: boolean) {
  const [saved, setSaved] = React.useState({ railWide: false, sidebar: 220, collapsed: false });
  React.useLayoutEffect(() => {
    try {
      const { localStorage } = window;
      const width = Number(localStorage.getItem("layout:sidebar-width"));
      setSaved({
        railWide: localStorage.getItem("layout:rail-expanded") === "1",
        sidebar: width > 0 ? Math.min(400, Math.max(180, width)) : 220,
        collapsed: admin && localStorage.getItem("layout:admin-sidebar-collapsed") === "1",
      });
    } catch {
      // Storage can be blocked; the shell then uses the defaults too.
    }
  }, [admin]);
  return saved;
}

/**
 * What the person sees while a signed-in area is still loading: from its shell layout
 * (`app/w/[ws]/layout.tsx` and the account, admin, notes and feedback layouts) while the
 * session and workspace resolve, and from `AreaLoading` when navigating between areas.
 *
 * It mirrors `AppShell` geometry for the current path (rail, sidebar, 44px top bar) so the
 * real shell replaces it without the page jumping.
 */
export function ShellSkeleton() {
  const t = useTranslations("common");
  // Null outside the app router (component tests): draw the usual rail and sidebar.
  const frame = frameFor(usePathname() ?? "/w/-");
  const saved = useSavedWidths(frame.admin);
  return (
    <div aria-busy="true" aria-live="polite" className="flex min-h-[calc(100dvh-var(--banner-height))] bg-background">
      <span className="sr-only">{t("loading")}</span>
      {frame.rail ? (
        <div className="sticky top-[var(--banner-height)] h-[calc(100dvh-var(--banner-height))] shrink-0 self-start">
          <div
            aria-hidden="true"
            data-slot="shell-skeleton-rail"
            data-rail={saved.railWide ? "full" : "compact"}
            className="flex h-full w-[52px] flex-col items-center gap-1.5 border-r border-border bg-rail py-2.5 rail-wide:w-[180px] rail-wide:items-stretch rail-wide:bg-sidebar rail-wide:px-2.5"
          >
            <Skeleton className="mb-2.5 size-8 rounded-lg" />
            {RAIL_ITEMS.map((id) => (
              <Skeleton key={id} className="size-[34px] rounded-lg rail-wide:w-full" />
            ))}
            <div className="flex-1" />
            <Skeleton className="size-[34px] rounded-lg" />
            <Skeleton className="size-[26px] rounded-full" />
          </div>
        </div>
      ) : null}
      {frame.sidebar ? (
        <div className="sticky top-[var(--banner-height)] hidden h-[calc(100dvh-var(--banner-height))] self-start md:flex">
          <div
            aria-hidden="true"
            data-slot="shell-skeleton-sidebar"
            style={{ "--sidebar-width": `${saved.sidebar}px` } as React.CSSProperties}
            className={cn(
              "flex h-full w-[52px] shrink-0 flex-col items-center gap-0.5 overflow-y-auto border-r border-border bg-sidebar px-2 py-3.5",
              !saved.collapsed && "md:w-[var(--sidebar-width)] md:items-stretch md:px-2.5",
            )}
          >
            <Skeleton className={cn("mx-2 mb-2.5 hidden h-4 w-28", !saved.collapsed && "md:block")} />
            {SIDEBAR_ITEMS.map((id) => (
              <Skeleton key={id} className={cn("size-8", !saved.collapsed && "md:h-[30px] md:w-full")} />
            ))}
          </div>
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <div
          aria-hidden="true"
          data-slot="shell-skeleton-topbar"
          className="sticky top-[var(--banner-height)] z-30 flex h-11 shrink-0 items-center gap-2 border-b border-border bg-background px-3 md:gap-3 md:px-5"
        >
          <Skeleton className="h-3 w-40" />
          <div className="flex-1" />
          <Skeleton className="size-[30px] lg:w-60" />
          <Skeleton className="h-8 w-8 sm:w-28" />
        </div>
        {frame.sidebar ? <div aria-hidden="true" className="h-10 shrink-0 border-b border-border bg-sidebar md:hidden" /> : null}
        <main className="min-w-0 flex-1">
          <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
            <div className="flex flex-col gap-2 border-b border-border pb-3">
              <Skeleton className="h-7 w-52" />
              <Skeleton className="h-3 w-72 max-w-full" />
            </div>
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
              <RowSkeleton />
              <RowSkeleton />
              <RowSkeleton />
              <RowSkeleton />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
