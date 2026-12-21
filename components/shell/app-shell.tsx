"use client";

import { Plus, Search } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { Fragment } from "react";
import { ProjectIcon } from "@/components/projects/project-icon";
import { PROJECT_GROUP_LABEL_KEYS, type RailItem, type SidebarItem } from "@/components/shell/nav-items";
import { NavProgress } from "@/components/shell/nav-progress";
import { UserMenu } from "@/components/shell/user-menu";
import { Button } from "@/components/ui/button";
import { WorkspaceIcon } from "@/components/workspaces/workspace-icon";
import type { ProjectIconData } from "@/lib/projects/icons";
import { cn } from "@/lib/utils";

export type { RailItem, SidebarItem } from "@/components/shell/nav-items";

/** 52px light rail: workspace tile and account menu on top, areas, then the workspace switcher at the bottom. */
export function Rail({
  workspaceId,
  workspaceInitials,
  workspaceIconKey,
  workspaceName,
  items,
  user,
  signedIn = true,
  workspaceHref = "/",
}: {
  workspaceId?: string;
  workspaceInitials: string;
  /** `workspaces.icon_key`: a preset glyph, or null for the workspace's initials. */
  workspaceIconKey?: string | null;
  /** Accessible name of the tile; Home is its own rail item, so the tile is named after the workspace. */
  workspaceName: string;
  items: RailItem[];
  /** Account menu, directly under the workspace tile; omitted in signed-out shells. */
  user?: { id: string; name: string; email?: string | null; avatarUrl?: string | null };
  signedIn?: boolean;
  workspaceHref?: string;
}) {
  const t = useTranslations("nav");
  const railLink = (item: RailItem) => (
    <Link
      key={item.id}
      href={item.href}
      aria-label={item.label}
      title={item.label}
      aria-current={item.active ? "page" : undefined}
      className={cn(
        "relative flex size-[34px] items-center justify-center rounded-lg text-rail-foreground transition-colors hover:bg-card/70 [&_svg]:size-4",
        item.active && "bg-card text-primary shadow-sm",
        "pointer-coarse:h-12 pointer-coarse:w-16 pointer-coarse:flex-col pointer-coarse:gap-0.5",
      )}
    >
      <NavProgress />
      <item.icon aria-hidden="true" strokeWidth={1.5} />
      <span aria-hidden="true" className="hidden w-full truncate text-center text-[10px] pointer-coarse:block">
        {item.label}
      </span>
      {item.dot ? <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-priority-high ring-2 ring-rail" /> : null}
    </Link>
  );
  return (
    <nav
      aria-label={t("areas")}
      className="flex h-full w-[52px] shrink-0 flex-col items-center gap-1.5 overflow-y-auto pointer-coarse:w-[68px] border-r border-border bg-rail py-2.5"
    >
      <Link href={workspaceHref} aria-label={workspaceName} title={workspaceName} className="mb-2.5 rounded-lg">
        <WorkspaceIcon workspaceId={workspaceId} initials={workspaceInitials} iconKey={workspaceIconKey} />
      </Link>
      {items.filter((item) => !item.bottom).map(railLink)}
      <div className="flex-1" />
      {items.filter((item) => item.bottom).map(railLink)}
      {signedIn && user ? <UserMenu user={user} /> : null}
    </nav>
  );
}

/** Context sidebar: 220px from 1280px up, a 52px icon strip from 768px. Content changes by area (issues, wiki, settings). */
export function Sidebar({
  title,
  titleKey,
  titleIcon,
  items,
  starred,
  tree,
}: {
  /** Heading of the area; for a project it is the project name. */
  title: string;
  /** Set in project areas: switches the heading to the static project row (the key itself is not shown). */
  titleKey?: string;
  titleIcon?: React.ReactNode;
  items: SidebarItem[];
  starred?: SidebarItem[];
  /** Wiki spaces: the page tree. Drawn only in the 220px sidebar; below `xl` the content area opens it as a drawer. */
  tree?: React.ReactNode;
}) {
  const t = useTranslations("nav");
  const tw = useTranslations("wiki");
  // Footer items (Project settings) are pinned to the bottom, below any starred entries.
  const body = items.filter((item) => !item.footer);
  const footer = items.filter((item) => item.footer);
  const link = (item: SidebarItem) => {
    const Icon = item.icon;
    return (
      <Link
        key={item.id}
        href={item.href}
        title={item.label}
        aria-current={item.active ? "page" : undefined}
        className={cn(
          "flex h-[30px] items-center gap-2 rounded-md px-2.5 text-sm transition-colors hover:bg-accent max-xl:size-8 max-xl:justify-center max-xl:gap-0 max-xl:px-0",
          "pointer-coarse:max-xl:h-12 pointer-coarse:max-xl:w-16 pointer-coarse:max-xl:shrink-0 pointer-coarse:max-xl:flex-col",
          item.active && "bg-primary-subtle font-semibold text-primary-strong hover:bg-primary-subtle",
        )}
      >
        {/* Icons show at every width, so an item looks the same expanded and collapsed. */}
        {item.project ? (
          <ProjectIcon {...item.project} className="size-4 shrink-0" />
        ) : Icon ? (
          <Icon aria-hidden="true" className="size-4 shrink-0" />
        ) : null}
        <span className="truncate max-xl:sr-only pointer-coarse:max-xl:not-sr-only pointer-coarse:max-xl:w-full pointer-coarse:max-xl:truncate pointer-coarse:max-xl:text-center pointer-coarse:max-xl:text-[10px]">
          {item.label}
        </span>
        {item.badge ? (
          <span className="ml-auto rounded-full bg-primary-subtle px-1.5 text-[10px] font-semibold text-primary-strong max-xl:hidden">
            {item.badge}
          </span>
        ) : null}
        {item.dot ? <span className="ml-auto size-1.5 rounded-full bg-priority-high max-xl:hidden" /> : null}
        <NavProgress />
      </Link>
    );
  };
  return (
    <aside
      aria-label={title}
      className="flex h-full w-[52px] shrink-0 flex-col items-center gap-0.5 overflow-y-auto border-r border-border bg-sidebar px-2 py-3.5 pointer-coarse:max-xl:w-[68px] xl:w-[220px] xl:items-stretch xl:px-2.5"
    >
      {titleKey ? (
        // Project header: static, same row metrics as the nav items below. Not a link, not a button.
        <div className="hidden h-[30px] items-center gap-2 px-2.5 pb-0.5 text-sm font-semibold xl:flex">
          {titleIcon ?? <span aria-hidden="true" className="size-4 shrink-0" />}
          <span className="truncate">{title}</span>
        </div>
      ) : (
        <div className="hidden px-2 pb-2.5 text-base font-semibold xl:block">{title}</div>
      )}
      {body.map((item, index) => {
        const group = item.group;
        const startsGroup = group !== undefined && group !== body[index - 1]?.group;
        return (
          <Fragment key={item.id}>
            {startsGroup && group ? (
              <>
                <div className="hidden px-2.5 pt-3 pb-1 text-xs text-muted-foreground xl:block">{t(PROJECT_GROUP_LABEL_KEYS[group])}</div>
                <div aria-hidden="true" className="my-1 w-6 border-t border-border xl:hidden" />
              </>
            ) : null}
            {link(item)}
          </Fragment>
        );
      })}
      {tree ? (
        <div className="mt-3 hidden min-h-0 flex-1 flex-col gap-1 overflow-y-auto border-t border-border pt-3 xl:flex">
          <div className="px-2.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{tw("pagesHeading")}</div>
          {tree}
        </div>
      ) : null}
      {starred?.length ? (
        <>
          <div className="hidden px-2.5 pt-[18px] pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground xl:block">
            {t("starred")}
          </div>
          <div aria-hidden="true" className="my-1.5 w-6 border-t border-border xl:hidden" />
          {starred.map(link)}
        </>
      ) : null}
      {footer.length ? (
        <div className="mt-auto flex flex-col gap-0.5 border-t border-border pt-2 max-xl:items-center">{footer.map(link)}</div>
      ) : null}
    </aside>
  );
}

/** 44px top bar: breadcrumb, search (opens the command palette), + Create, optional actions. Compact under 1024px so it never overflows. */
export function Topbar({
  breadcrumb,
  breadcrumbProject,
  homeHref,
  onSearch,
  onCreate,
  actions,
}: {
  breadcrumb: string[];
  /** Its icon is drawn before the breadcrumb part that equals the project key. */
  breadcrumbProject?: ProjectIconData;
  /** When set, the first crumb links here (account and admin shells). Workspace pages leave it out: the rail tile is the way home. */
  homeHref?: string;
  onSearch?: () => void;
  onCreate?: () => void;
  actions?: React.ReactNode;
}) {
  const t = useTranslations("nav");
  const last = breadcrumb.length - 1;
  return (
    <header className="sticky top-0 z-30 flex h-11 shrink-0 items-center gap-2 border-b border-border bg-background px-3 md:gap-3 md:px-5">
      <nav aria-label={t("breadcrumb")} className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
        {breadcrumb.map((part, i) => (
          <span
            key={breadcrumb.slice(0, i + 1).join("/")}
            className={cn("flex min-w-0 items-center gap-1.5", i === last ? "font-semibold text-foreground" : "max-sm:sr-only")}
          >
            {breadcrumbProject && part === breadcrumbProject.projectKey ? <ProjectIcon {...breadcrumbProject} className="size-4" /> : null}
            {i === 0 && homeHref ? (
              <Link
                href={homeHref}
                title={t("home")}
                className={cn("truncate rounded-sm hover:text-primary hover:underline", i < last && "max-w-48")}
              >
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
      <div className="flex-1" />
      {onSearch ? (
        <button
          type="button"
          onClick={onSearch}
          aria-label={t("searchOrJump")}
          className="flex size-[30px] shrink-0 items-center justify-center rounded-lg border border-border bg-card text-sm text-muted-foreground hover:border-border-strong lg:w-60 lg:justify-between lg:px-2.5"
        >
          <span className="flex items-center gap-2">
            <Search className="size-4" />
            <span className="hidden lg:inline">{t("searchOrJump")}</span>
          </span>
          <kbd className="hidden font-mono text-[11px] lg:inline">{t("commandKey")}</kbd>
        </button>
      ) : null}
      {onCreate ? (
        <Button size="default" onClick={onCreate} aria-label={t("createIssue")} className="max-sm:size-8 max-sm:px-0">
          <Plus className="size-4" aria-hidden="true" />
          <span className="max-sm:sr-only">{t("createIssue")}</span>
        </Button>
      ) : null}
      {actions}
    </header>
  );
}

/** Full shell: rail | sidebar | (topbar over content). Phone layouts collapse the sidebar (see docs/architecture.md). */
export function AppShell({
  rail,
  sidebar,
  topbar,
  mobileNav,
  children,
}: {
  rail: React.ReactNode;
  sidebar?: React.ReactNode;
  topbar: React.ReactNode;
  /** Phone-only section tabs shown under the top bar while the sidebar is hidden. */
  mobileNav?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useTranslations("nav");
  return (
    <div className="flex min-h-screen bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        {t("skipToContent")}
      </a>
      <div className="sticky top-0 h-dvh shrink-0 self-start">{rail}</div>
      {sidebar ? <div className="sticky top-0 hidden h-dvh self-start md:flex">{sidebar}</div> : null}
      <div className="flex min-w-0 flex-1 flex-col">
        {topbar}
        {mobileNav}
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">
          {children}
        </main>
      </div>
    </div>
  );
}
