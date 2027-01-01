"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ProjectIcon } from "@/components/projects/project-icon";
import type { RailItem } from "@/components/shell/nav-items";
import { NavProgress } from "@/components/shell/nav-progress";
import { UserAvatar } from "@/components/ui/avatar";
import type { ProjectIconData } from "@/lib/projects/icons";
import { cn } from "@/lib/utils";

const ROW =
  "relative flex h-[30px] w-full shrink-0 flex-row items-center justify-start gap-2 rounded-md px-2.5 text-sm font-normal text-foreground transition-colors hover:bg-accent [&_svg]:size-4";
const ROW_ACTIVE = "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground";
const ROW_COLLAPSED =
  "relative flex h-9 w-9 shrink-0 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold text-rail-foreground transition-colors hover:bg-card/70 hover:text-foreground [&_svg]:size-4";
const ROW_COLLAPSED_ACTIVE = "bg-card text-primary shadow-sm hover:bg-card";
const labelClass = (collapsed: boolean) => cn("max-w-full truncate leading-none", collapsed ? "sr-only" : "px-0");

export type RailProject = ProjectIconData & { name: string; href: string; active?: boolean };

/**
 * Sidenav: icon + label rows for every global area, then starred projects with
 * their full names, then the account link at the foot. 180px wide, or a 52px
 * icon strip while a panel is docked.
 */
export function Rail({
  items,
  projects = [],
  user,
  signedIn = true,
  collapsed = false,
}: {
  items: RailItem[];
  /** Starred projects, shown under a "Starred" label with their full name. */
  projects?: RailProject[];
  user?: { id: string; name: string; email?: string | null; avatarUrl?: string | null };
  signedIn?: boolean;
  /** Collapse to icons only while a ticket panel or AI chat is docked. */
  collapsed?: boolean;
}) {
  const t = useTranslations("nav");
  return (
    <nav
      aria-label={t("areas")}
      className={cn(
        "flex h-full shrink-0 flex-col gap-0.5 bg-rail py-3",
        collapsed ? "w-[52px] items-center px-2" : "w-[180px] items-stretch px-2.5",
      )}
    >
      <div
        className={cn(
          "flex min-h-0 w-full flex-1 flex-col gap-0.5 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          collapsed ? "items-center" : "items-stretch",
        )}
      >
        {items.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            title={collapsed ? item.label : undefined}
            aria-label={collapsed ? item.label : undefined}
            aria-current={item.active ? "page" : undefined}
            className={cn(collapsed ? ROW_COLLAPSED : ROW, item.active && (collapsed ? ROW_COLLAPSED_ACTIVE : ROW_ACTIVE))}
          >
            <NavProgress />
            <item.icon aria-hidden="true" strokeWidth={1.5} />
            <span className={labelClass(collapsed)}>{item.shortLabel ?? item.label}</span>
          </Link>
        ))}
        {projects.length > 0 ? (
          <>
            {collapsed ? (
              <div aria-hidden="true" className="my-1 w-6 border-t border-border" />
            ) : (
              <div className="shrink-0 px-2.5 pt-3 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                {t("starred")}
              </div>
            )}
            {projects.map((project) => (
              <Link
                key={project.projectId}
                href={project.href}
                title={collapsed ? project.name : undefined}
                aria-label={collapsed ? project.name : undefined}
                aria-current={project.active ? "page" : undefined}
                className={cn(collapsed ? ROW_COLLAPSED : ROW, project.active && (collapsed ? ROW_COLLAPSED_ACTIVE : ROW_ACTIVE))}
              >
                <NavProgress />
                <ProjectIcon
                  projectId={project.projectId}
                  projectKey={project.projectKey}
                  iconKey={project.iconKey}
                  className="size-4 shrink-0 rounded-full"
                />
                <span className={labelClass(collapsed)}>{project.name}</span>
              </Link>
            ))}
          </>
        ) : null}
      </div>
      {signedIn && user ? (
        <Link
          href="/account/profile"
          title={user.name}
          aria-label={user.name}
          className={cn(
            "shrink-0 items-center rounded-lg text-rail-foreground transition-colors hover:bg-accent",
            collapsed ? "flex size-9 justify-center rounded-full hover:bg-card/70" : "flex h-[30px] w-full gap-2 px-2.5",
          )}
        >
          <UserAvatar id={user.id} name={user.name} src={user.avatarUrl} className="size-6 shrink-0" />
          <span className={cn("min-w-0 truncate text-sm", collapsed ? "sr-only" : "")}>{user.name}</span>
        </Link>
      ) : null}
    </nav>
  );
}
