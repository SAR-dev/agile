"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ProjectIcon } from "@/components/projects/project-icon";
import type { RailItem } from "@/components/shell/nav-items";
import { NavProgress } from "@/components/shell/nav-progress";
import { UserMenu } from "@/components/shell/user-menu";
import { UserAvatar } from "@/components/ui/avatar";
import type { ProjectIconData } from "@/lib/projects/icons";
import { cn } from "@/lib/utils";

const ROW =
  "relative flex h-9 w-9 shrink-0 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold text-rail-foreground transition-colors hover:bg-card/70 hover:text-foreground md:h-[30px] md:w-full md:flex-row md:justify-start md:gap-2 md:rounded-md md:px-2.5 md:text-sm md:font-normal md:text-foreground md:hover:bg-accent [&_svg]:size-4 md:[&_svg]:size-4";
const ROW_ACTIVE =
  "bg-card text-primary shadow-sm md:bg-primary md:text-primary-foreground md:shadow-none hover:bg-card md:hover:bg-primary md:hover:text-primary-foreground";
const labelClass = (collapsed: boolean) => cn("max-w-full truncate px-1 leading-none", collapsed ? "sr-only" : "max-md:sr-only md:px-0");

export type RailProject = ProjectIconData & { name: string; href: string; active?: boolean };

/**
 * Sidenav: icon + label rows for every global area, then starred projects with
 * their full names, then the account menu at the foot. 180px from 768px up,
 * a 52px icon strip on phones or while a panel is docked.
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
        "flex h-full w-[52px] shrink-0 flex-col items-center gap-0.5 bg-rail px-2 py-3 md:items-stretch",
        collapsed ? "md:w-[52px]" : "md:w-[180px] md:px-2.5",
      )}
    >
      <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto [scrollbar-width:none] md:items-stretch md:gap-0.5 [&::-webkit-scrollbar]:hidden">
        {items.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            title={collapsed ? item.label : undefined}
            aria-label={collapsed ? item.label : undefined}
            aria-current={item.active ? "page" : undefined}
            className={cn(ROW, item.active && ROW_ACTIVE)}
          >
            <NavProgress />
            <item.icon aria-hidden="true" strokeWidth={1.5} />
            <span className={labelClass(collapsed)}>{item.shortLabel ?? item.label}</span>
          </Link>
        ))}
        {projects.length > 0 ? (
          <>
            <div className="hidden shrink-0 px-2.5 pt-3 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase md:block">
              {t("starred")}
            </div>
            <div aria-hidden="true" className="my-1 w-6 border-t border-border md:hidden" />
            {projects.map((project) => (
              <Link
                key={project.projectId}
                href={project.href}
                title={collapsed ? project.name : undefined}
                aria-label={collapsed ? project.name : undefined}
                aria-current={project.active ? "page" : undefined}
                className={cn(ROW, project.active && ROW_ACTIVE)}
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
        <>
          <Link
            href="/account/profile"
            title={user.name}
            aria-label={collapsed ? user.name : undefined}
            className={cn(
              "hidden shrink-0 items-center rounded-lg text-rail-foreground transition-colors hover:bg-accent md:flex",
              collapsed ? "size-9 justify-center rounded-full hover:bg-card/70" : "h-[30px] w-full gap-2 px-2.5 hover:bg-accent",
            )}
          >
            <UserAvatar id={user.id} name={user.name} src={user.avatarUrl} className="size-6 shrink-0" />
            <span className={cn("min-w-0 truncate text-sm", collapsed ? "sr-only" : "")}>{user.name}</span>
          </Link>
          <div className="md:hidden">
            <UserMenu user={user} />
          </div>
        </>
      ) : null}
    </nav>
  );
}
