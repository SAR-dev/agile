"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { sidebarFor } from "@/components/shell/nav-items";
import { projectKeyFromPath, sectionFromPath } from "@/components/shell/shell-nav";
import { useRailCollapsed } from "@/components/shell/use-rail-collapsed";
import { ChatSkeleton } from "@/components/system/chat-skeleton";
import { NotesSkeleton } from "@/components/system/notes-skeleton";
import { PageSkeletonBody } from "@/components/system/page-skeleton";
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
  return { rail: section !== "feedback", sidebar: sidebar !== null };
}

/** The sidebar width this browser remembers, so the placeholder matches the shell that follows. */
function useSavedSidebar() {
  const [width, setWidth] = React.useState(220);
  React.useLayoutEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem("layout:sidebar-width"));
      setWidth(saved > 0 ? Math.min(400, Math.max(180, saved)) : 220);
    } catch {
      // Storage can be blocked; the shell then uses the default too.
    }
  }, []);
  return width;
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
  const pathname = usePathname() ?? "/w/-";
  const frame = frameFor(pathname);
  const isChat = pathname.includes("/chat");
  const isNotes = pathname.startsWith("/notes");
  const sidebarWidth = useSavedSidebar();
  const [railCollapsed] = useRailCollapsed();
  return (
    <div aria-busy="true" aria-live="polite" className="flex min-h-[calc(100dvh-var(--banner-height))] flex-col bg-rail">
      <span className="sr-only">{t("loading")}</span>
      <div
        aria-hidden="true"
        data-slot="shell-skeleton-topbar"
        className="sticky top-[var(--banner-height)] z-30 flex h-11 shrink-0 items-center gap-2 bg-rail px-3 md:px-4"
      >
        <div className="h-3 w-40 rounded bg-border" />
        <div className="flex-1" />
        <div className="h-[30px] w-[30px] rounded-lg bg-card lg:w-60" />
        <div className="flex-1" />
        <div className="h-8 w-8 rounded-lg bg-card sm:w-24" />
      </div>
      <div className="flex flex-1">
        <div className="flex min-w-0 flex-1 border-t border-border bg-background">
          {frame.rail ? (
            <div
              aria-hidden="true"
              data-slot="shell-skeleton-rail"
              className={cn(
                "flex w-[52px] shrink-0 flex-col items-center gap-1 border-r border-border bg-sidebar px-2 py-3",
                !railCollapsed && "md:w-[180px] md:items-stretch md:gap-0.5 md:px-2.5",
              )}
            >
              {RAIL_ITEMS.map((id) => (
                <div key={id} className={cn("size-9 rounded-xl bg-card/70", !railCollapsed && "md:h-[30px] md:w-full md:rounded-md")} />
              ))}
            </div>
          ) : null}
          {frame.sidebar ? (
            <div className="sticky top-[calc(44px+var(--banner-height))] hidden h-[calc(100dvh-44px-var(--banner-height))] self-start md:flex">
              <div
                aria-hidden="true"
                data-slot="shell-skeleton-sidebar"
                style={{ "--sidebar-width": `${sidebarWidth}px` } as React.CSSProperties}
                className="flex h-full w-[52px] shrink-0 flex-col overflow-y-auto border-r border-border bg-sidebar md:w-[var(--sidebar-width)]"
              >
                <div className="flex h-14 shrink-0 items-center border-b border-border px-2 md:px-2.5">
                  <Skeleton className="size-8 rounded-xl md:h-9 md:w-full" />
                </div>
                <div className="flex flex-col items-center gap-0.5 px-2 py-3 md:items-stretch md:px-2.5">
                  {SIDEBAR_ITEMS.map((id) => (
                    <Skeleton key={id} className="size-8 md:h-[30px] md:w-full" />
                  ))}
                </div>
              </div>
            </div>
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col">
            <main className="flex min-w-0 flex-1 flex-col">
              {isChat ? (
                <ChatSkeleton label={t("loading")} />
              ) : isNotes ? (
                <NotesSkeleton label={t("loading")} />
              ) : (
                <PageSkeletonBody label={t("loading")} />
              )}
            </main>
          </div>
        </div>
      </div>
    </div>
  );
}
