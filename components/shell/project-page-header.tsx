import type * as React from "react";
import type { NavT } from "@/components/shell/nav-items";
import { projectSidebarItems } from "@/components/shell/project-nav-items";
import type { FrameSection } from "@/components/shell/shell-nav";
import { PageHeader } from "./page-header";

type ProjectPageHeaderProps = {
  section: FrameSection;
  nav: NavT;
  workspaceSlug: string;
  projectKey: string;
  triage?: { enabled: boolean; count: number };
  docs?: { key: string; name: string }[];
  canManageProject?: boolean;
  /** Page-specific count or range shown after the sidebar badge. */
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  wide?: boolean;
};

/**
 * Header for project pages: mirrors the selected sidebar entry (icon, label and
 * badge/count) instead of repeating the project key, which the breadcrumb and
 * sidebar ProjectCard already show. `PageHeader` keeps it vertically centered.
 */
export function ProjectPageHeader({
  section,
  nav,
  workspaceSlug,
  projectKey,
  triage,
  docs,
  canManageProject,
  meta,
  actions,
  wide,
}: ProjectPageHeaderProps) {
  const active = projectSidebarItems({ t: nav, workspaceSlug, section, projectKey, triage, docs, canManageProject }).find(
    (item) => item.active,
  );
  const Icon = active?.icon;
  const badge = active?.badge !== undefined ? <span className="font-mono text-xs">{active.badge}</span> : null;

  return (
    <PageHeader
      wide={wide}
      icon={Icon ? <Icon className="size-5 text-muted-foreground" aria-hidden="true" /> : undefined}
      title={active?.label ?? nav("overview")}
      meta={
        badge || meta ? (
          <span className="flex items-center gap-2 text-sm">
            {badge}
            {badge && meta ? <span aria-hidden="true">·</span> : null}
            {meta}
          </span>
        ) : undefined
      }
      actions={actions}
    />
  );
}
