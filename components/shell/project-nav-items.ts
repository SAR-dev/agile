import {
  BarChart3,
  CalendarDays,
  CircleDot,
  Columns3,
  FileText,
  Gauge,
  GitCompareArrows,
  Inbox,
  ListTodo,
  Rocket,
  Route,
  Settings,
  Timer,
  Users,
  Zap,
} from "lucide-react";
import type { NavT, SidebarItem } from "@/components/shell/nav-items";
import type { FrameSection } from "@/components/shell/shell-nav";

/**
 * One project's sidebar entries, in display order and grouped for the shell.
 * Split from nav-items.ts to keep that file under the size ratchet; the types
 * are imported type-only, so there is no runtime cycle.
 */
export function projectSidebarItems({
  t,
  workspaceSlug,
  section,
  projectKey,
  triage,
  docs,
}: {
  t: NavT;
  workspaceSlug: string;
  section: FrameSection;
  projectKey?: string;
  triage?: { enabled: boolean; count: number };
  docs?: { key: string; name: string }[];
}): SidebarItem[] {
  const base = `/w/${workspaceSlug}`;
  const project = `${base}/p/${projectKey ?? ""}`;
  const triageCount = triage?.enabled ? triage.count : 0;
  return [
    { id: "overview", label: t("overview"), href: project, icon: Gauge, active: section === "overview", group: "work" },
    { id: "board", label: t("board"), href: `${project}/board`, icon: Columns3, active: section === "board", group: "work" },
    { id: "backlog", label: t("backlog"), href: `${project}/backlog`, icon: ListTodo, active: section === "backlog", group: "work" },
    {
      id: "issues",
      label: t("issues"),
      href: `${project}/issues`,
      icon: CircleDot,
      active: section === "issues" || section === "issue",
      group: "work",
    },
    // Triage is only a destination when the project enables it; the page itself still
    // explains that when reached from an old link.
    ...(triage?.enabled
      ? [
          {
            id: "triage",
            label: t("triage"),
            href: `${project}/triage`,
            icon: Inbox,
            active: section === "triage",
            group: "work" as const,
            badge: triageCount > 0 ? triageCount : undefined,
          },
        ]
      : []),
    { id: "epics", label: t("epics"), href: `${project}/epics`, icon: Zap, active: section === "epics", group: "work" },
    {
      id: "sprints",
      label: t("sprints"),
      href: `${project}/sprints`,
      icon: Timer,
      active: section === "sprints" || section === "sprint-report",
      group: "planning",
    },
    { id: "roadmap", label: t("roadmap"), href: `${project}/roadmap`, icon: Route, active: section === "roadmap", group: "planning" },
    {
      id: "releases",
      label: t("releases"),
      href: `${project}/releases`,
      icon: Rocket,
      active: section === "releases",
      group: "planning",
    },
    {
      id: "calendar",
      label: t("calendar"),
      href: `${project}/calendar`,
      icon: CalendarDays,
      active: section === "calendar",
      group: "planning",
    },
    {
      id: "meetings",
      label: t("meetings"),
      href: `${project}/meetings`,
      icon: Users,
      active: section === "meetings",
      group: "planning",
    },
    // Workspace Reports already filters by ?project=; it keeps the project context on that page.
    {
      id: "reports",
      label: t("reports"),
      href: `${base}/reports?project=${projectKey ?? ""}`,
      icon: BarChart3,
      group: "insights",
    },
    {
      id: "baselines",
      label: t("baselines"),
      href: `${project}/baselines`,
      icon: GitCompareArrows,
      active: section === "baselines",
      group: "insights",
    },
    // Linked wiki spaces (D1) sit in their own Docs group; the space pages themselves use
    // the wiki shell, so these entries are never the active one.
    ...(docs ?? []).map((space) => ({
      id: `space:${space.key}`,
      label: space.name,
      href: `${base}/wiki/${space.key}`,
      icon: FileText,
      group: "docs" as const,
    })),
    {
      id: "project-settings",
      label: t("projectSettings"),
      href: `${project}/settings`,
      icon: Settings,
      active: section === "project-settings",
    },
  ];
}
