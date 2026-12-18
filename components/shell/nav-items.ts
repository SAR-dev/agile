import {
  Activity,
  ArrowLeft,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  CircleDot,
  Columns3,
  FileText,
  Folder,
  FolderKanban,
  Gauge,
  GitCompareArrows,
  HardDrive,
  HeartPulse,
  Home,
  Image as ImageIcon,
  Inbox,
  KeyRound,
  LayoutGrid,
  ListChecks,
  ListTodo,
  type LucideIcon,
  Mail,
  Megaphone,
  MonitorPlay,
  Rocket,
  Route,
  ScrollText,
  Search,
  Settings,
  Shapes,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Timer,
  User,
  UserCog,
  Users,
  Webhook,
  Workflow,
  Zap,
} from "lucide-react";
import type { AdminPage, FrameSection } from "@/components/shell/shell-nav";
import type { ProjectIconData } from "@/lib/projects/icons";

/**
 * One place that owns every rail and sidebar entry: label key, icon and active rule live on the
 * item, so a destination looks the same wherever it appears and a missing icon is a type error
 * (it used to degrade silently to the label's first letter).
 */

export type NavT = (key: string) => string;

export type ShellWorkspace = { slug: string; name: string; initials: string; role?: "owner" | "member" };

export type RailItem = { id: string; label: string; href: string; icon: LucideIcon; active?: boolean; dot?: boolean };

/** Sidebar grouping for project navigation: daily work, planning, insights (and docs in Phase 3). */
export type ProjectNavGroup = "work" | "planning" | "insights" | "docs";

/** Message key for each group header, shared by the desktop sidebar and the mobile strip. */
export const PROJECT_GROUP_LABEL_KEYS: Record<ProjectNavGroup, string> = {
  work: "groupWork",
  planning: "groupPlanning",
  insights: "groupInsights",
  docs: "groupDocs",
};

export type SidebarItem = {
  id: string;
  label: string;
  href: string;
  active?: boolean;
  /** Required for fixed entries; starred projects use `project` instead. */
  icon?: LucideIcon;
  project?: ProjectIconData;
  /** Renders a group header before this item (project sidebar only). */
  group?: ProjectNavGroup;
  /** Small count pill (for example open triage items). */
  badge?: number;
};

/** Sections that live under one project (they share the project sidebar and the Projects rail item). */
export const PROJECT_SECTIONS: readonly FrameSection[] = [
  "overview",
  "board",
  "backlog",
  "issues",
  "triage",
  "epics",
  "sprints",
  "sprint-report",
  "roadmap",
  "releases",
  "calendar",
  "meetings",
  "baselines",
  "project-settings",
  "issue",
];

export function isProjectSection(section: FrameSection): boolean {
  return PROJECT_SECTIONS.includes(section);
}

/**
 * Rail: global areas only. Every section maps to exactly one active rail item
 * (dashboard → Home, settings → Settings), so the user is never left without a "you are here".
 * With no workspace slug (guests, users without a workspace) no `/w//…` links are produced.
 */
export function railItems(t: NavT, workspace: ShellWorkspace, section: FrameSection, unread: boolean, signedIn = true): RailItem[] {
  // System admin pages are instance-wide: the rail points back to the workspace list, not one workspace.
  if (section === "admin") {
    return [
      { id: "workspaces", label: t("yourWorkspaces"), href: "/w", icon: Building2, active: false },
      { id: "admin", label: t("systemAdmin"), href: "/admin", icon: ShieldCheck, active: true },
    ];
  }
  if (!workspace.slug) {
    return signedIn ? [{ id: "workspaces", label: t("workspaces"), href: "/w", icon: Building2, active: false }] : [];
  }
  const base = `/w/${workspace.slug}`;
  return [
    { id: "workspaces", label: t("workspaces"), href: "/w", icon: Building2, active: false },
    { id: "home", label: t("home"), href: base, icon: Home, active: section === "home" || section === "dashboard" },
    {
      id: "projects",
      label: t("projects"),
      href: `${base}/projects`,
      icon: FolderKanban,
      active: isProjectSection(section) || section === "projects",
    },
    { id: "wiki", label: t("wiki"), href: `${base}/wiki`, icon: FileText, active: section === "wiki" || section === "wiki-space" },
    {
      id: "notifications",
      label: t("notifications"),
      href: `${base}/notifications`,
      icon: Bell,
      active: section === "notifications",
      dot: unread,
    },
    { id: "search", label: t("search"), href: `${base}/search`, icon: Search, active: section === "search" },
    { id: "settings", label: t("settings"), href: `${base}/settings`, icon: Settings, active: section === "settings" },
  ];
}

export type SidebarInput = {
  t: NavT;
  workspace: ShellWorkspace;
  section: FrameSection;
  projectKey?: string;
  /** Triage availability and open count for the current project; absent hides the Triage item. */
  triage?: { enabled: boolean; count: number };
  /** Wiki spaces linked to the current project (D1); shown as the Docs group. */
  docs?: { key: string; name: string }[];
  spaceKey?: string;
  accountPage?: string;
  settingsItem: string;
  adminPage: AdminPage;
};

/** Context sidebar: only entries that belong to the current area; global destinations stay in the rail and top bar. */
export function sidebarFor({
  t,
  workspace,
  section,
  projectKey,
  triage,
  docs,
  spaceKey,
  accountPage,
  settingsItem,
  adminPage,
}: SidebarInput): {
  title: string;
  titleKey?: string;
  items: SidebarItem[];
} {
  const base = `/w/${workspace.slug}`;
  if (section === "admin") {
    const item = (id: AdminPage, label: string, href: string, icon: LucideIcon): SidebarItem => ({
      id,
      label,
      href,
      icon,
      active: adminPage === id,
    });
    return {
      title: t("systemAdmin"),
      items: [
        item("overview", t("overview"), "/admin", Gauge),
        item("users", t("users"), "/admin/users", UserCog),
        item("workspaces", t("workspaces"), "/admin/workspaces", Building2),
        item("activity", t("activity"), "/admin/activity", Activity),
        item("health", t("health"), "/admin/health", HeartPulse),
        item("audit", t("auditLog"), "/admin/audit", ScrollText),
        item("announcements", t("announcements"), "/admin/announcements", Megaphone),
        item("settings", t("imageSettings"), "/admin/settings/images", ImageIcon),
        item("video-settings", t("videoSettings"), "/admin/settings/video", MonitorPlay),
      ],
    };
  }
  if (isProjectSection(section)) {
    const project = `${base}/p/${projectKey ?? ""}`;
    const triageCount = triage?.enabled ? triage.count : 0;
    return {
      title: t("project"),
      titleKey: projectKey,
      items: [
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
      ],
    };
  }
  if (section === "wiki" || section === "wiki-space") {
    return {
      title: t("wiki"),
      items: [
        { id: "all", label: t("allSpaces"), href: `${base}/wiki`, icon: LayoutGrid, active: section === "wiki" },
        ...(spaceKey
          ? [{ id: "space", label: spaceKey, href: `${base}/wiki/${spaceKey}`, icon: Folder, active: section === "wiki-space" }]
          : []),
      ],
    };
  }
  if (section === "account") {
    return {
      title: t("account"),
      items: [
        { id: "profile", label: t("profile"), href: "/account/profile", icon: User, active: accountPage === "profile" },
        { id: "security", label: t("security"), href: "/account/security", icon: ShieldCheck, active: accountPage === "security" },
        { id: "workspaces", label: t("workspaces"), href: "/account/workspaces", icon: Building2, active: accountPage === "workspaces" },
        {
          id: "notifications",
          label: t("notifications"),
          href: "/account/notifications",
          icon: Bell,
          active: accountPage === "notifications",
        },
      ],
    };
  }
  if (section === "settings") {
    const item = (id: string, label: string, href: string, icon: LucideIcon): SidebarItem => ({
      id,
      label,
      href,
      icon,
      active: settingsItem === id,
    });
    return {
      title: t("settings"),
      items: [
        item("workspace", t("backToWorkspace"), base, ArrowLeft),
        item("general", t("general"), `${base}/settings`, SlidersHorizontal),
        item("members", t("members"), `${base}/settings/members`, Users),
        item("invites", t("invites"), `${base}/settings/invites`, Mail),
        item("statuses", t("statuses"), `${base}/settings/statuses`, ListChecks),
        item("types", t("types"), `${base}/settings/types`, Shapes),
        item("tokens", t("tokens"), `${base}/settings/tokens`, KeyRound),
        item("webhooks", t("webhooks"), `${base}/settings/webhooks`, Webhook),
        item("automations", t("automations"), `${base}/settings/automations`, Workflow),
        item("storage", t("storage"), `${base}/settings/storage`, HardDrive),
        item("ai", t("ai"), `${base}/settings/ai`, Sparkles),
      ],
    };
  }
  // Workspace area (home, dashboard, projects, search, notifications). Settings, Search and
  // Notifications are rail/top-bar destinations and are not repeated here.
  return {
    title: workspace.name,
    items: [
      { id: "home", label: t("home"), href: base, icon: Home, active: section === "home" },
      { id: "reports", label: t("reports"), href: `${base}/reports`, icon: BarChart3, active: section === "reports" },
      { id: "projects", label: t("projects"), href: `${base}/projects`, icon: FolderKanban, active: section === "projects" },
    ],
  };
}
