"use client";

import { PanelLeft, Star } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Fragment } from "react";
import { ProjectIcon } from "@/components/projects/project-icon";
import type { RailItem } from "@/components/shell/nav-items";
import { NavProgress } from "@/components/shell/nav-progress";
import { UserMenu } from "@/components/shell/user-menu";
import { WorkspaceSwitcher } from "@/components/shell/workspace-switcher";
import { Tooltip } from "@/components/ui/tooltip";
import { WorkspaceIcon } from "@/components/workspaces/workspace-icon";
import type { ProjectIconData } from "@/lib/projects/icons";
import { cn } from "@/lib/utils";

export type RailProject = ProjectIconData & { name: string; href: string; starred: boolean; active: boolean };

/**
 * Light rail: workspace menu pinned at the top; personal entries, workspace areas and the caller's
 * starred and current projects scrolling in the middle; Settings and the account menu pinned at the bottom. 52px and icon-only on phones; from 768px
 * the user can expand it to a 180px column of full-width rows, icon left and name right.
 * The choice is remembered in this browser and toggled from the top of the rail.
 */
export function Rail({
  workspaceId,
  workspaceInitials,
  workspaceIconKey,
  workspaceName,
  items,
  projects = [],
  projectsLoaded = false,
  user,
  signedIn = true,
  workspaceHref = "/",
  switchable = false,
  tooltips = false,
  forceCompact = false,
}: {
  /** Icon-only for now, whatever the user chose; the saved choice is untouched. */
  forceCompact?: boolean;
  /** Styled hover labels in place of the native `title`, for the icon-only rail. */
  tooltips?: boolean;
  workspaceId?: string;
  workspaceInitials: string;
  /** `workspaces.icon_key`: a preset glyph, or null for the workspace's initials. */
  workspaceIconKey?: string | null;
  /** Accessible name of the tile; Home is its own rail item, so the tile is named after the workspace. */
  workspaceName: string;
  items: RailItem[];
  /** Only starred and active ones are listed, from 768px up, where their heading link replaces the Projects item. */
  projects?: RailProject[];
  /** Set once the list has arrived; only then does an empty list say so. */
  projectsLoaded?: boolean;
  /** Account menu, directly under the workspace tile; omitted in signed-out shells. */
  user?: { id: string; name: string; email?: string | null; avatarUrl?: string | null };
  signedIn?: boolean;
  workspaceHref?: string;
  /** The tile opens the workspace menu; otherwise it is a plain link to `workspaceHref`. */
  switchable?: boolean;
}) {
  const t = useTranslations("nav");
  const [expanded, setExpanded] = React.useState(false);
  React.useEffect(() => {
    try {
      setExpanded(window.localStorage.getItem("layout:rail-expanded") === "1");
    } catch {
      // Storage can be blocked; the collapsed default still works.
    }
  }, []);
  const toggle = React.useCallback(() => {
    setExpanded((previous) => {
      const next = !previous;
      try {
        window.localStorage.setItem("layout:rail-expanded", next ? "1" : "0");
      } catch {
        // Keep the change for this visit only.
      }
      return next;
    });
  }, []);
  const isExpanded = expanded && !forceCompact;
  const showTips = tooltips || !isExpanded;
  const tip = (key: string, label: string, child: React.ReactNode) => (
    <Tooltip key={key} label={label} side="right" enabled={showTips}>
      {child}
    </Tooltip>
  );
  const nativeTitle = (label: string) => (showTips ? undefined : label);
  const listed = projects.filter((project) => project.starred || project.active);
  const inListedProject = listed.some((project) => project.active);
  // Inside a listed project its own row is the marked one. That list only shows from 768px,
  // so on phones Projects keeps the highlight.
  const activeOnPhonesOnly = (item: RailItem) => item.id === "projects" && inListedProject;
  const anchor = (item: RailItem) => (
    <Link
      href={item.href}
      aria-label={item.label}
      title={nativeTitle(item.label)}
      aria-current={item.active && !activeOnPhonesOnly(item) ? "page" : undefined}
      className={cn(
        "relative flex size-[34px] shrink-0 flex-col items-center justify-center rounded-lg text-rail-foreground transition-colors hover:bg-card/70 rail-wide:h-[30px] rail-wide:w-full rail-wide:shrink-0 rail-wide:flex-row rail-wide:justify-start rail-wide:gap-2 rail-wide:rounded-md rail-wide:px-2.5 rail-wide:text-sm rail-wide:text-foreground rail-wide:hover:bg-accent [&_svg]:size-4 rail-wide:[&_svg]:stroke-2",
        item.active && activeOnPhonesOnly(item) && "max-md:bg-card max-md:text-primary max-md:shadow-sm",
        item.active &&
          !activeOnPhonesOnly(item) &&
          "bg-card text-primary shadow-sm rail-wide:bg-primary-subtle rail-wide:font-semibold rail-wide:text-primary-strong rail-wide:hover:bg-primary-subtle rail-wide:shadow-none",
        // From 768px the "Projects" heading link stands in for this item.
        item.id === "projects" && "rail-wide:hidden",
      )}
    >
      <NavProgress />
      <item.icon aria-hidden="true" strokeWidth={1.5} />
      <span className="hidden min-w-0 truncate rail-wide:block">{item.shortLabel ?? item.label}</span>
      {item.dot ? (
        <span className="absolute top-1.5 right-1.5 size-2 rail-wide:top-3 rail-wide:right-2.5 rounded-full bg-priority-high ring-2 ring-rail" />
      ) : null}
    </Link>
  );
  const railLink = (item: RailItem) => tip(item.id, item.label, anchor(item));
  const projectSection = (all: RailItem) => {
    // On the all-projects page itself; inside a project its own row is the marked one.
    const onAll = all.active && !inListedProject;
    return (
      <div key="rail-projects" className="hidden w-full shrink-0 flex-col items-center gap-0.5 md:flex rail-wide:items-stretch">
        <Link
          href={all.href}
          title={t("allProjects")}
          aria-current={onAll ? "page" : undefined}
          className={cn(
            "mt-1.5 hidden h-[30px] shrink-0 items-center rail-wide:flex rounded-md px-2.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
            onAll && "bg-primary-subtle font-semibold text-primary-strong hover:bg-primary-subtle hover:text-primary-strong",
          )}
        >
          <NavProgress />
          {t("projects")}
        </Link>
        <ul aria-label={t("projects")} className="flex w-full flex-col gap-0.5">
          {listed.map((project) => (
            <li key={project.projectId} className="flex w-full shrink-0 justify-center">
              <Tooltip label={project.name} side="right" enabled={showTips}>
                <Link
                  href={project.href}
                  title={nativeTitle(project.name)}
                  aria-current={project.active ? "true" : undefined}
                  className={cn(
                    "flex size-[34px] items-center justify-center gap-2 rounded-md text-sm transition-colors hover:bg-accent rail-wide:h-[30px] rail-wide:w-full rail-wide:justify-start rail-wide:px-2.5",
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
                  <span className="min-w-0 truncate sr-only rail-wide:not-sr-only rail-wide:truncate">{project.name}</span>
                </Link>
              </Tooltip>
            </li>
          ))}
        </ul>
        {projectsLoaded && projects.length === 0 ? (
          <p className="hidden px-2.5 py-1 text-xs text-muted-foreground rail-wide:block">{t("noProjects")}</p>
        ) : null}
        {projectsLoaded && projects.length > 0 && !projects.some((project) => project.starred) ? (
          <Tooltip label={t("noStarredProjects")} side="right" enabled={showTips}>
            <Link
              href={all.href}
              title={nativeTitle(t("noStarredProjects"))}
              className="flex size-[34px] shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground rail-wide:h-auto rail-wide:w-full rail-wide:justify-start rail-wide:px-2.5 rail-wide:py-1 rail-wide:text-xs"
            >
              <NavProgress />
              <Star aria-hidden="true" strokeWidth={1.5} className="size-4 rail-wide:hidden" />
              <span className="sr-only rail-wide:not-sr-only">{t("noStarredProjects")}</span>
            </Link>
          </Tooltip>
        ) : null}
      </div>
    );
  };
  return (
    <nav
      id="rail-primary-nav"
      aria-label={t("areas")}
      data-rail={isExpanded ? "full" : "compact"}
      className="flex h-full w-[52px] shrink-0 flex-col items-center gap-1.5 overflow-hidden border-r border-border bg-rail py-2.5 rail-wide:w-[180px] rail-wide:items-stretch rail-wide:gap-0.5 rail-wide:bg-sidebar rail-wide:px-2.5 rail-wide:py-3.5"
    >
      {/* Reversed once expanded: the toggle sits above the tile in the narrow rail, and at its right in the wide one. */}
      <div className="flex w-full shrink-0 flex-col items-center gap-1.5 rail-wide:flex-row-reverse rail-wide:items-start rail-wide:gap-1">
        {forceCompact ? null : (
          <Tooltip label={expanded ? t("collapseRail") : t("expandRail")} side="right" enabled={showTips}>
            <button
              type="button"
              onClick={toggle}
              aria-expanded={expanded}
              aria-controls="rail-primary-nav"
              aria-label={expanded ? t("collapseRail") : t("expandRail")}
              title={showTips ? undefined : expanded ? t("collapseRail") : t("expandRail")}
              className="hidden size-[34px] shrink-0 items-center justify-center rounded-lg text-rail-foreground transition-colors hover:bg-card/70 rail-wide:h-9 rail-wide:w-8 rail-wide:rounded-md rail-wide:text-muted-foreground rail-wide:hover:bg-accent rail-wide:hover:text-foreground md:flex [&_svg]:size-4"
            >
              <PanelLeft aria-hidden="true" strokeWidth={1.5} />
            </button>
          </Tooltip>
        )}
        <div className="flex min-w-0 flex-col items-center rail-wide:flex-1 rail-wide:items-stretch">
          {switchable ? (
            <WorkspaceSwitcher
              workspaceId={workspaceId}
              initials={workspaceInitials}
              iconKey={workspaceIconKey}
              name={workspaceName}
              href={workspaceHref}
              tooltip={showTips}
            />
          ) : (
            <Link
              href={workspaceHref}
              aria-label={workspaceName}
              title={workspaceName}
              className="mb-2.5 flex shrink-0 items-center gap-2 rounded-lg rail-wide:h-[30px] rail-wide:rounded-md rail-wide:px-2.5 rail-wide:[&>*:first-child]:size-5 rail-wide:[&>*:first-child]:text-[9px]"
            >
              <WorkspaceIcon workspaceId={workspaceId} initials={workspaceInitials} iconKey={workspaceIconKey} />
              <span className="hidden min-w-0 truncate text-sm font-semibold rail-wide:block">{workspaceName}</span>
            </Link>
          )}
        </div>
      </div>
      <div
        data-slot="rail-scroll"
        className="flex min-h-0 w-full flex-1 flex-col items-center gap-1.5 overflow-y-auto [scrollbar-width:none] rail-wide:items-stretch rail-wide:gap-0.5 [&::-webkit-scrollbar]:hidden"
      >
        {items
          .filter((item) => !item.bottom)
          .map((item) => (
            <Fragment key={item.id}>
              {item.heading ? (
                <span className="hidden shrink-0 px-2.5 pt-3 pb-1 text-xs text-muted-foreground rail-wide:block">{item.heading}</span>
              ) : null}
              {railLink(item)}
              {item.id === "projects" ? projectSection(item) : null}
            </Fragment>
          ))}
      </div>
      <div className="flex w-full shrink-0 flex-col items-center gap-1.5 border-t border-border pt-1.5 rail-wide:items-stretch rail-wide:gap-0.5">
        {items.filter((item) => item.bottom).map(railLink)}
        {signedIn && user ? <UserMenu user={user} tooltip={showTips} /> : null}
      </div>
    </nav>
  );
}
