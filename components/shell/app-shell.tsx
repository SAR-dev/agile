"use client";

import { PanelLeft, Search } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Fragment } from "react";
import { ProjectIcon } from "@/components/projects/project-icon";
import { PROJECT_GROUP_LABEL_KEYS, type SidebarItem } from "@/components/shell/nav-items";
import { NavProgress } from "@/components/shell/nav-progress";
import { ResizeHandle, useResizableWidth } from "@/components/ui/resize-handle";
import { Tooltip } from "@/components/ui/tooltip";
import type { ProjectIconData } from "@/lib/projects/icons";
import { cn } from "@/lib/utils";

export type { RailItem, SidebarItem } from "@/components/shell/nav-items";

/** Context sidebar: resizable (220px by default) from 768px up, a 52px icon strip while something is docked. Content changes by area (tickets, wiki, settings). */
export function Sidebar({
  title,
  items,
  starred,
  tree,
  footer,
  header,
  collapsed = false,
}: {
  /** Icon strip with tooltips, whatever the screen width. */
  collapsed?: boolean;
  /** Heading of the area; for a project it is the project name. */
  title: string;
  items: SidebarItem[];
  starred?: SidebarItem[];
  /** Wiki spaces: the page tree. Drawn only in the 220px sidebar; below `md` the content area opens it as a drawer. */
  tree?: React.ReactNode;
  /** Pinned to the bottom; used where the sidebar is the only navigation column (admin). */
  footer?: React.ReactNode;
  /** Replaces the title heading (the project card, the admin tile). */
  header?: React.ReactNode;
}) {
  const t = useTranslations("nav");
  const tw = useTranslations("wiki");
  const panel = useResizableWidth("layout:sidebar-width", { defaultWidth: 220, min: 180, max: 400 });
  // The docked state collapses for its parent; the toggle collapses on the user's own choice.
  const [userCollapsed, setUserCollapsed] = React.useState(false);
  React.useEffect(() => {
    try {
      setUserCollapsed(window.localStorage.getItem("layout:sidebar-collapsed") === "1");
    } catch {
      // Storage can be blocked; the expanded default still works.
    }
  }, []);
  const toggleCollapse = React.useCallback(() => {
    setUserCollapsed((previous) => {
      const next = !previous;
      try {
        window.localStorage.setItem("layout:sidebar-collapsed", next ? "1" : "0");
      } catch {
        // Keep the change for this visit only.
      }
      return next;
    });
  }, []);
  const isCollapsed = collapsed || userCollapsed;
  const link = (item: SidebarItem) => {
    const Icon = item.icon;
    const anchor = (
      <Link
        href={item.href}
        title={isCollapsed ? undefined : item.label}
        aria-current={item.active ? "page" : undefined}
        className={cn(
          "flex h-[30px] shrink-0 items-center gap-2 rounded-md px-2.5 text-sm transition-colors hover:bg-accent side-narrow:size-8 side-narrow:justify-center side-narrow:gap-0 side-narrow:px-0",
          item.active && "bg-primary font-semibold text-primary-foreground hover:bg-primary",
        )}
      >
        {/* Icons show at every width, so an item looks the same expanded and collapsed. */}
        {item.project ? (
          <ProjectIcon {...item.project} className="size-4 shrink-0" />
        ) : Icon ? (
          <Icon aria-hidden="true" className="size-4 shrink-0" />
        ) : null}
        <span className="truncate side-narrow:sr-only">{item.label}</span>
        {item.badge ? (
          <span className="ml-auto rounded-full bg-card px-1.5 text-[10px] font-semibold text-primary-strong side-narrow:hidden">
            {item.badge}
          </span>
        ) : null}
        {item.dot ? <span className="ml-auto size-1.5 rounded-full bg-priority-high side-narrow:hidden" /> : null}
        <NavProgress />
      </Link>
    );
    return (
      <Tooltip key={item.id} label={item.label} side="right" enabled={isCollapsed}>
        {anchor}
      </Tooltip>
    );
  };
  const heading = header ?? <div className="hidden px-2 py-1 text-base font-semibold side-wide:block">{title}</div>;
  return (
    <div className="relative flex h-full shrink-0" data-collapsed={isCollapsed || undefined}>
      <aside
        id="sidebar-primary-nav"
        aria-label={title}
        style={{ "--sidebar-width": `${panel.width}px` } as React.CSSProperties}
        className="flex h-full w-[52px] shrink-0 flex-col items-center gap-0.5 overflow-y-auto rounded-tl-2xl border-r border-border bg-sidebar px-2 py-3 side-wide:w-[var(--sidebar-width)] side-wide:items-stretch side-wide:px-2.5"
      >
        <div className="mb-2.5 flex w-full shrink-0 flex-col-reverse items-center gap-1.5 side-wide:flex-row side-wide:items-start side-wide:gap-1">
          <div className="flex w-full min-w-0 flex-col items-center side-wide:flex-1 side-wide:items-stretch">{heading}</div>
          {collapsed ? null : (
            <Tooltip label={isCollapsed ? t("expandRail") : t("collapseRail")} side="right" enabled={isCollapsed}>
              <button
                type="button"
                onClick={toggleCollapse}
                aria-expanded={!isCollapsed}
                aria-controls="sidebar-primary-nav"
                aria-label={isCollapsed ? t("expandRail") : t("collapseRail")}
                title={isCollapsed ? undefined : t("collapseRail")}
                className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&_svg]:size-4"
              >
                <PanelLeft aria-hidden="true" strokeWidth={1.5} />
              </button>
            </Tooltip>
          )}
        </div>
        {items.map((item, index) => {
          const group = item.group;
          const startsGroup = group !== undefined && group !== items[index - 1]?.group;
          return (
            <Fragment key={item.id}>
              {startsGroup && group ? (
                <>
                  <div className="hidden px-2.5 pt-3 pb-1 text-xs text-muted-foreground side-wide:block">
                    {t(PROJECT_GROUP_LABEL_KEYS[group])}
                  </div>
                  <div aria-hidden="true" className="my-1 w-6 border-t border-border side-wide:hidden" />
                </>
              ) : null}
              {item.separated ? <div aria-hidden="true" className="my-1.5 w-full border-t border-border side-narrow:w-6" /> : null}
              {link(item)}
            </Fragment>
          );
        })}
        {tree ? (
          <div className="mt-3 hidden min-h-0 flex-1 flex-col gap-1 overflow-y-auto border-t border-border pt-3 side-wide:flex">
            <div className="px-2.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{tw("pagesHeading")}</div>
            {tree}
          </div>
        ) : null}
        {starred?.length ? (
          <>
            <div className="hidden px-2.5 pt-[18px] pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground side-wide:block">
              {t("starred")}
            </div>
            <div aria-hidden="true" className="my-1.5 w-6 border-t border-border side-wide:hidden" />
            {starred.map(link)}
          </>
        ) : null}
        {footer ? (
          <div className="mt-auto flex w-full shrink-0 flex-col gap-0.5 border-t border-border pt-1.5 side-narrow:items-center">
            {footer}
          </div>
        ) : null}
      </aside>
      <ResizeHandle
        label={t("resizeSidebar")}
        edge="right"
        panel={panel}
        className="absolute inset-y-0 -right-1 z-40 hidden side-wide:flex"
      />
    </div>
  );
}

/** 44px top bar: breadcrumb, search (opens the command palette), + Create, optional actions. Compact under 1024px so it never overflows. */
export function Topbar({
  breadcrumb,
  breadcrumbProject,
  brand,
  homeHref,
  onSearch,
  createMenu,
  actions,
  compact = false,
}: {
  /** Search shrinks to its icon, when a docked panel narrows the bar. */
  compact?: boolean;
  breadcrumb: string[];
  /** Its icon is drawn before the breadcrumb part that equals the project key. */
  breadcrumbProject?: ProjectIconData;
  /** The workspace name at the start of the bar; links to the workspace home. */
  brand?: { label: string; href: string };
  /** When set, the first crumb links here (account and admin shells). Workspace pages leave it out: the rail tile is the way home. */
  homeHref?: string;
  onSearch?: () => void;
  /** The `Create` menu; shells without a workspace leave it out. */
  createMenu?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const t = useTranslations("nav");
  const last = breadcrumb.length - 1;
  return (
    <header className="sticky top-[var(--banner-height)] z-30 flex h-11 shrink-0 items-center gap-2 bg-rail px-3 md:gap-3 md:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-4">
        {brand ? (
          <Link
            href={brand.href}
            title={t("home")}
            className="max-w-40 shrink-0 truncate rounded-sm text-base font-semibold max-sm:sr-only"
          >
            {brand.label}
            <NavProgress />
          </Link>
        ) : null}
        <nav aria-label={t("breadcrumb")} className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          {breadcrumb.map((part, i) => (
            <span
              key={breadcrumb.slice(0, i + 1).join("/")}
              className={cn("flex min-w-0 items-center gap-1.5", i === last ? "font-semibold text-foreground" : "max-sm:sr-only")}
            >
              {breadcrumbProject && part === breadcrumbProject.projectKey ? (
                <ProjectIcon {...breadcrumbProject} className="size-4" />
              ) : null}
              {i === 0 && homeHref ? (
                <Link href={homeHref} title={t("home")} className={cn("truncate rounded-sm hover:underline", i < last && "max-w-48")}>
                  {part}
                  <NavProgress />
                </Link>
              ) : (
                <span className={cn("truncate", i < last && "max-w-48")}>{part}</span>
              )}
              {i < last ? (
                <span aria-hidden="true" className="shrink-0">
                  ›
                </span>
              ) : null}
            </span>
          ))}
        </nav>
      </div>
      {onSearch ? (
        <button
          type="button"
          onClick={onSearch}
          aria-label={t("searchOrJump")}
          className="flex size-[30px] shrink-0 items-center justify-center rounded-lg border border-border bg-card text-sm text-muted-foreground hover:border-border-strong lg:w-60 lg:justify-between lg:px-2.5 data-compact:w-[30px] data-compact:justify-center data-compact:px-0"
          data-compact={compact || undefined}
        >
          <span className="flex items-center gap-2">
            <Search className="size-4" />
            <span className={cn("hidden", !compact && "lg:inline")}>{t("searchOrJump")}</span>
          </span>
          <kbd className={cn("hidden font-mono text-[11px]", !compact && "lg:inline")}>{t("commandKey")}</kbd>
        </button>
      ) : null}
      <div className="flex shrink-0 items-center justify-end gap-2 md:flex-1">
        {createMenu}
        {actions}
      </div>
    </header>
  );
}

/** Sticky columns start under the 44px top bar. */
const BELOW_TOPBAR = "top-[calc(44px+var(--banner-height))] h-[calc(100dvh-44px-var(--banner-height))]";

/** Full shell: topbar over (rail | sidebar | content). Phone layouts collapse the sidebar (see docs/architecture.md). */
export function AppShell({
  rail,
  sidebar,
  topbar,
  mobileNav,
  dock,
  fullScreen = false,
  fullScreenSlot,
  children,
}: {
  /** Right-hand column beside the page, such as the AI chat. */
  dock?: React.ReactNode;
  /** Hides the sidebar, section tabs, page and dock, leaving `fullScreenSlot` under the top bar. */
  fullScreen?: boolean;
  fullScreenSlot?: React.ReactNode;
  /** Omitted where the sidebar carries everything (the feedback board). */
  rail?: React.ReactNode;
  sidebar?: React.ReactNode;
  topbar: React.ReactNode;
  /** Phone-only section tabs shown under the top bar while the sidebar is hidden. */
  mobileNav?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useTranslations("nav");
  return (
    <div className="flex min-h-[calc(100dvh-var(--banner-height))] flex-col bg-rail">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        {t("skipToContent")}
      </a>
      {topbar}
      <div className="flex flex-1">
        {rail ? <div className={cn("sticky shrink-0 self-start", BELOW_TOPBAR)}>{rail}</div> : null}
        {/* The light panel sits inside the chrome with one rounded corner. */}
        <div className="flex min-w-0 flex-1 rounded-tl-2xl border-t border-l border-border bg-background">
          {sidebar ? <div className={cn("sticky hidden self-start", BELOW_TOPBAR, !fullScreen && "md:flex")}>{sidebar}</div> : null}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className={fullScreen ? "hidden" : "contents"}>{mobileNav}</div>
            {fullScreenSlot}
            <main id="main" tabIndex={-1} className={cn("min-w-0 flex-1 outline-none", fullScreen && "hidden")}>
              {children}
            </main>
          </div>
          <div className={fullScreen ? "hidden" : "contents"}>{dock}</div>
        </div>
      </div>
    </div>
  );
}
