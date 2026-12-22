"use client";

import { LayoutGrid } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Fragment } from "react";
import { ProjectIcon } from "@/components/projects/project-icon";
import type { RailItem } from "@/components/shell/nav-items";
import { NavProgress } from "@/components/shell/nav-progress";
import { UserMenu } from "@/components/shell/user-menu";
import { WorkspaceIcon } from "@/components/workspaces/workspace-icon";
import type { ProjectIconData } from "@/lib/projects/icons";
import { cn } from "@/lib/utils";

export type RailProject = ProjectIconData & { name: string; href: string; active: boolean };

/**
 * Light rail: workspace tile, areas (with the caller's projects listed), then the bottom group
 * and account menu. 52px and icon-only on phones; from 768px a 180px sidebar of full-width rows, icon left and name right.
 */
export function Rail({
  workspaceId,
  workspaceInitials,
  workspaceIconKey,
  workspaceName,
  items,
  projects = [],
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
  /** Listed from 768px up, where their heading replaces the Projects item. */
  projects?: RailProject[];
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
        "relative flex size-[34px] shrink-0 flex-col items-center justify-center rounded-lg text-rail-foreground transition-colors hover:bg-card/70 md:h-[30px] md:w-full md:shrink-0 md:flex-row md:justify-start md:gap-2 md:rounded-md md:px-2.5 md:text-sm md:text-foreground md:hover:bg-accent [&_svg]:size-4 md:[&_svg]:stroke-2",
        item.active &&
          "bg-card text-primary shadow-sm md:bg-primary-subtle md:font-semibold md:text-primary-strong md:hover:bg-primary-subtle md:shadow-none",
        // From 768px the "Projects" heading and its icon stand in for this item.
        item.id === "projects" && "md:hidden",
      )}
    >
      <NavProgress />
      <item.icon aria-hidden="true" strokeWidth={1.5} />
      <span className="hidden min-w-0 truncate md:block">{item.shortLabel ?? item.label}</span>
      {item.dot ? (
        <span className="absolute top-1.5 right-1.5 size-2 md:top-3 md:right-2.5 rounded-full bg-priority-high ring-2 ring-rail" />
      ) : null}
    </Link>
  );
  const projectSection = (all: RailItem) => {
    // On the all-projects page itself; inside a project its own row is the marked one.
    const onAll = all.active && !projects.some((project) => project.active);
    return (
      <div key="rail-projects" className="hidden min-h-24 w-full shrink flex-col gap-0.5 md:flex">
        <div className="flex shrink-0 items-center justify-between pt-3 pr-1 pl-2.5 text-xs text-muted-foreground">
          <span aria-hidden="true">{t("projects")}</span>
          <Link
            href={all.href}
            aria-label={t("allProjects")}
            title={t("allProjects")}
            aria-current={onAll ? "page" : undefined}
            className={cn(
              "flex size-6 items-center justify-center rounded-md transition-colors hover:bg-accent",
              onAll && "bg-primary-subtle text-primary-strong hover:bg-primary-subtle",
            )}
          >
            <NavProgress />
            <LayoutGrid aria-hidden="true" className="size-4" />
          </Link>
        </div>
        <ul aria-label={t("projects")} className="flex min-h-0 w-full flex-col gap-0.5 overflow-y-auto">
          {projects.map((project) => (
            <li key={project.projectId} className="w-full shrink-0">
              <Link
                href={project.href}
                title={project.name}
                aria-current={project.active ? "true" : undefined}
                className={cn(
                  "flex h-[30px] w-full items-center gap-2 rounded-md px-2.5 text-sm transition-colors hover:bg-accent",
                  project.active && "bg-primary-subtle font-semibold text-primary-strong hover:bg-primary-subtle",
                )}
              >
                <NavProgress />
                <ProjectIcon
                  projectId={project.projectId}
                  projectKey={project.projectKey}
                  iconKey={project.iconKey}
                  className="size-4 shrink-0 rounded-full"
                />
                <span className="min-w-0 truncate">{project.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  };
  return (
    <nav
      aria-label={t("areas")}
      className="flex h-full w-[52px] shrink-0 flex-col items-center gap-1.5 overflow-y-auto border-r border-border bg-rail py-2.5 md:w-[180px] md:items-stretch md:gap-0.5 md:bg-sidebar md:px-2.5 md:py-3.5"
    >
      <Link
        href={workspaceHref}
        aria-label={workspaceName}
        title={workspaceName}
        className="mb-2.5 flex shrink-0 items-center gap-2 rounded-lg md:h-[30px] md:rounded-md md:px-2.5 md:[&>*:first-child]:size-5 md:[&>*:first-child]:text-[9px]"
      >
        <WorkspaceIcon workspaceId={workspaceId} initials={workspaceInitials} iconKey={workspaceIconKey} />
        <span className="hidden min-w-0 truncate text-sm font-semibold md:block">{workspaceName}</span>
      </Link>
      {items
        .filter((item) => !item.bottom)
        .map((item) => (
          <Fragment key={item.id}>
            {railLink(item)}
            {item.id === "projects" ? projectSection(item) : null}
          </Fragment>
        ))}
      <div className="flex-1" />
      {items.filter((item) => item.bottom).map(railLink)}
      {signedIn && user ? <UserMenu user={user} /> : null}
    </nav>
  );
}
