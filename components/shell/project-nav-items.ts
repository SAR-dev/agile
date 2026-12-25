import {
  BarChart3,
  Bot,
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
  chatEnabled,
}: {
  t: NavT;
  workspaceSlug: string;
  section: FrameSection;
  projectKey?: string;
  triage?: { enabled: boolean; count: number };
  docs?: { key: string; name: string }[];
  chatEnabled?: boolean;
}): SidebarItem[] {
  const base = `/w/${workspaceSlug}`;
  const project = `${base}/p/${projectKey ?? ""}`;
  const triageCount = triage?.enabled ? triage.count : 0;
  return [
    // Overview is the project's home: it sits above the groups, with no header of its own.
    // `view=overview` keeps it on the overview even for people whose project landing is the board.
    { id: "overview", label: t("overview"), href: `${project}?view=overview`, icon: Gauge, active: section === "overview" },
    { id: "board", label: t("board"), href: `${project}/board`, icon: Columns3, active: section === "board", group: "work" },
    { id: "backlog", label: t("backlog"), href: `${project}/backlog`, icon: ListTodo, active: section === "backlog", group: "work" },
    {
      id: "tickets",
      label: t("tickets"),
      href: `${project}/tickets`,
      icon: CircleDot,
      active: section === "tickets" || section === "ticket",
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
    { id: "epics", label: t("epics"), href: `${project}/epics`, icon: Zap, active: section === "epics", group: "plan" },
    {
      id: "sprints",
      label: t("sprints"),
      href: `${project}/sprints`,
      icon: Timer,
      active: section === "sprints" || section === "sprint-report",
      group: "plan",
    },
    { id: "roadmap", label: t("roadmap"), href: `${project}/roadmap`, icon: Route, active: section === "roadmap", group: "plan" },
    { id: "releases", label: t("releases"), href: `${project}/releases`, icon: Rocket, active: section === "releases", group: "plan" },
    {
      id: "calendar",
      label: t("calendar"),
      href: `${project}/calendar`,
      icon: CalendarDays,
      active: section === "calendar",
      group: "plan",
    },
    // One Docs entry that opens the project's Docs page (D1: wiki spaces linked to this project).
    // It appears when at least one linked space is open to the caller, and always while the
    // Docs page itself is open (an old link to an empty page still shows where you are). The
    // space pages themselves use the wiki shell.
    ...((docs && docs.length > 0) || section === "docs"
      ? [{ id: "docs", label: t("docs"), href: `${project}/docs`, icon: FileText, active: section === "docs", group: "team" as const }]
      : []),
    // Chat is a sidebar destination only when the workspace AI server is on and the caller may use it;
    // the page itself 404s otherwise, so there is no "show while open" exception like Docs above.
    ...(chatEnabled
      ? [{ id: "chat", label: t("chat"), href: `${project}/chat`, icon: Bot, active: section === "chat", group: "team" as const }]
      : []),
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
    {
      id: "project-settings",
      label: t("settings"),
      href: `${project}/settings`,
      icon: Settings,
      active: section === "project-settings",
    },
  ];
}
