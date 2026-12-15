"use client";

import {
  Activity,
  ArrowLeft,
  Bell,
  Building2,
  CircleDot,
  Columns3,
  FileText,
  Folder,
  FolderKanban,
  HardDrive,
  Home,
  LayoutDashboard,
  LayoutGrid,
  ListTodo,
  Mail,
  Megaphone,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Timer,
  User,
  Users,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { ProjectIcon } from "@/components/projects/project-icon";
import { NavProgress } from "@/components/shell/nav-progress";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import type { ProjectIconData } from "@/lib/projects/icons";
import { cn } from "@/lib/utils";

export type RailItem = { id: string; label: string; href: string; icon: React.ReactNode; active?: boolean; dot?: boolean };

/** 52px light rail: workspace switcher on top, areas, account at the bottom. */
export function Rail({
  workspaceInitials,
  items,
  user,
  accountHref = "/account/profile",
  accountActive = false,
  workspaceHref = "/",
}: {
  workspaceInitials: string;
  items: RailItem[];
  user: { id: string; name: string };
  accountHref?: string;
  accountActive?: boolean;
  workspaceHref?: string;
}) {
  const t = useTranslations("nav");
  return (
    <nav aria-label={t("areas")} className="flex w-[52px] shrink-0 flex-col items-center gap-1.5 border-r border-border bg-rail py-2.5">
      <Link
        href={workspaceHref}
        aria-label={t("home")}
        title={t("home")}
        className="mb-2.5 flex size-8 items-center justify-center rounded-lg bg-primary text-xs font-semibold text-primary-foreground"
      >
        {workspaceInitials}
      </Link>
      {items.map((item) => (
        <Link
          key={item.id}
          href={item.href}
          aria-label={item.label}
          title={item.label}
          aria-current={item.active ? "page" : undefined}
          className={cn(
            "relative flex size-[34px] items-center justify-center rounded-lg text-rail-foreground transition-colors hover:bg-card/70 [&_svg]:size-4",
            item.active && "bg-card text-primary shadow-sm",
          )}
        >
          <NavProgress />
          {item.icon}
          {item.dot ? <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-priority-high ring-2 ring-rail" /> : null}
        </Link>
      ))}
      <div className="flex-1" />
      <Link
        href={accountHref}
        aria-label={t("accountNamed", { name: user.name })}
        aria-current={accountActive ? "page" : undefined}
        className={cn(
          "flex size-[34px] items-center justify-center rounded-lg transition-colors hover:bg-card/70",
          accountActive && "bg-card shadow-sm",
        )}
      >
        <UserAvatar id={user.id} name={user.name} className="size-[26px]" />
      </Link>
    </nav>
  );
}

export type SidebarItem = { id: string; label: string; href: string; active?: boolean; project?: ProjectIconData };

/** Icons shown when the sidebar collapses (768 to 1279px). Unknown ids fall back to the label's first letter. */
const SIDEBAR_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  home: Home,
  workspace: ArrowLeft,
  projects: FolderKanban,
  search: Search,
  notifications: Bell,
  settings: Settings,
  board: Columns3,
  backlog: ListTodo,
  issues: CircleDot,
  epics: Zap,
  sprints: Timer,
  wiki: FileText,
  all: LayoutGrid,
  space: Folder,
  general: SlidersHorizontal,
  members: Users,
  invites: Mail,
  storage: HardDrive,
  ai: Sparkles,
  profile: User,
  security: ShieldCheck,
  overview: LayoutDashboard,
  users: Users,
  workspaces: Building2,
  health: Activity,
  announcements: Megaphone,
};

/** Context sidebar: 220px from 1280px up, a 52px icon strip from 768px. Content changes by area (issues, wiki, settings). */
export function Sidebar({
  title,
  titleKey,
  titleIcon,
  items,
  starred,
}: {
  title: string;
  titleKey?: string;
  titleIcon?: React.ReactNode;
  items: SidebarItem[];
  starred?: SidebarItem[];
}) {
  const t = useTranslations("nav");
  const link = (item: SidebarItem) => {
    const Icon = SIDEBAR_ICONS[item.id];
    return (
      <Link
        key={item.id}
        href={item.href}
        title={item.label}
        aria-current={item.active ? "page" : undefined}
        className={cn(
          "flex h-[30px] items-center rounded-md px-2.5 text-sm transition-colors hover:bg-accent max-xl:size-8 max-xl:justify-center max-xl:px-0",
          item.active && "bg-primary-subtle font-semibold text-primary-strong hover:bg-primary-subtle",
        )}
      >
        <span aria-hidden="true" className="flex size-4 items-center justify-center text-xs font-semibold xl:hidden">
          {item.project ? null : Icon ? <Icon className="size-4" /> : item.label.charAt(0).toUpperCase()}
        </span>
        {item.project ? <ProjectIcon {...item.project} className="size-4 xl:mr-2" /> : null}
        <span className="truncate max-xl:sr-only">{item.label}</span>
        <NavProgress />
      </Link>
    );
  };
  return (
    <aside className="flex w-[52px] shrink-0 flex-col items-center gap-0.5 border-r border-border bg-sidebar px-2 py-3.5 xl:w-[220px] xl:items-stretch xl:px-2.5">
      <div className="hidden px-2 pb-2.5 text-base font-semibold xl:block">
        {titleIcon ? <span className="mr-2 inline-flex align-middle">{titleIcon}</span> : null}
        {title}
        {titleKey ? <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">{titleKey}</span> : null}
      </div>
      {items.map(link)}
      {starred?.length ? (
        <>
          <div className="hidden px-2.5 pt-[18px] pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground xl:block">
            {t("starred")}
          </div>
          <div aria-hidden="true" className="my-1.5 w-6 border-t border-border xl:hidden" />
          {starred.map(link)}
        </>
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
  /** Target of the first crumb (workspace name). Defaults to the workspace list. */
  homeHref?: string;
  onSearch?: () => void;
  onCreate?: () => void;
  actions?: React.ReactNode;
}) {
  const t = useTranslations("nav");
  const last = breadcrumb.length - 1;
  return (
    <header className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-3 md:gap-3 md:px-5">
      <nav aria-label={t("breadcrumb")} className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
        {breadcrumb.map((part, i) => (
          <span
            key={breadcrumb.slice(0, i + 1).join("/")}
            className={cn("flex min-w-0 items-center gap-1.5", i === last ? "font-semibold text-foreground" : "max-sm:sr-only")}
          >
            {i > 0 && breadcrumbProject && part === breadcrumbProject.projectKey ? (
              <ProjectIcon {...breadcrumbProject} className="size-4" />
            ) : null}
            {i === 0 ? (
              <Link
                href={homeHref ?? "/"}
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
        <Button size="default" onClick={onCreate} aria-label={t("createIssue")}>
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
      {rail}
      <div className="hidden md:flex">{sidebar}</div>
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
