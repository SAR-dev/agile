import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Bell,
  BookOpen,
  Bug,
  Building2,
  CalendarClock,
  Cat,
  FileText,
  Folder,
  FolderKanban,
  Gauge,
  HeartPulse,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  Lightbulb,
  ListTodo,
  type LucideIcon,
  Megaphone,
  MessageSquare,
  MonitorPlay,
  NotebookPen,
  Presentation,
  ScanSearch,
  ScrollText,
  Settings,
  ShieldCheck,
  SmilePlus,
  User,
  UserCog,
  Users,
} from "lucide-react";
import { notificationSidebarItems } from "@/components/shell/notification-nav-items";
import { projectSidebarItems } from "@/components/shell/project-nav-items";
import { settingsSidebarItems } from "@/components/shell/settings-nav-items";
import type { AdminPage, FrameSection, NotificationFilter } from "@/components/shell/shell-nav";
import { type HomeViewCounts, homeSidebar, reportsSidebar } from "@/components/shell/view-nav-items";
import { type ListQuery, listHref } from "@/lib/feedback/query";
import type { HomeView, ReportView } from "@/lib/nav/views";
import type { ProjectIconData } from "@/lib/projects/icons";
/**
 * One place that owns every rail and sidebar entry: label key, icon and active rule live on the
 * item, so a destination looks the same wherever it appears and a missing icon is a type error
 * (it used to degrade silently to the label's first letter).
 */

export type NavT = (key: string) => string;

export type ShellWorkspace = {
  /** Set when a real workspace is in scope (needed for uploaded icons); absent in admin shells. */
  id?: string;
  slug: string;
  name: string;
  initials: string;
  iconKey?: string | null;
  role?: "owner" | "member";
  /** AI is on for the workspace and the person may use it. */
  aiChat?: boolean;
};

export type RailItem = {
  id: string;
  label: string;
  /** Visible text under the icon when `label` is too long for the rail. */
  shortLabel?: string;
  href: string;
  icon: LucideIcon;
  active?: boolean;
  dot?: boolean;
  /** Starts the labelled "Workspace" group in the rail. */
  heading?: string;
  /** Rendered in the bottom group of the rail, above the account avatar. */
  bottom?: boolean;
};

/** Sidebar grouping: project areas plus the Flow group Reports uses. */
export type ProjectNavGroup = "work" | "plan" | "team" | "insights" | "flow";

/** Message key for each group header, shared by the desktop sidebar and the mobile strip. */
export const PROJECT_GROUP_LABEL_KEYS: Record<ProjectNavGroup, string> = {
  work: "groupWork",
  plan: "groupPlan",
  team: "groupTeam",
  insights: "groupInsights",
  flow: "groupFlow",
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
  /** Small attention dot instead of a count (unread mentions). */
  dot?: boolean;
  /** Draws a divider above this item, setting it apart from the group before. */
  separated?: boolean;
};

/** Sections that live under one project (they share the project sidebar and the Projects rail item). */
export const PROJECT_SECTIONS: readonly FrameSection[] = [
  "overview",
  "board",
  "backlog",
  "tickets",
  "triage",
  "epics",
  "sprints",
  "sprint-report",
  "roadmap",
  "releases",
  "docs",
  "calendar",
  "baselines",
  "project-reports",
  "project-settings",
  "ticket",
];

export function isProjectSection(section: FrameSection): boolean {
  return PROJECT_SECTIONS.includes(section);
}

/**
 * Rail: global areas only. Every area with a rail entry marks exactly that one active
 * (dashboard → Home, settings → Settings). Account, Notifications, Search and people
 * profiles have no entry, so nothing is marked there.
 * With no workspace slug (guests, users without a workspace) no `/w//…` links are produced.
 */
/** Link to the workspace list (`/w`), for shells with no workspace to open the switcher menu from. */
function workspaceSwitcher(t: NavT): RailItem {
  return {
    id: "workspaces",
    label: t("switchWorkspace"),
    shortLabel: t("switchWorkspaceShort"),
    href: "/w",
    icon: ArrowLeftRight,
    active: false,
  };
}

export function railItems(t: NavT, workspace: ShellWorkspace, section: FrameSection, _unread: boolean, signedIn = true): RailItem[] {
  // System admin pages are instance-wide: the rail points back to the workspace list, not one workspace.
  if (section === "admin") {
    return [workspaceSwitcher(t), { id: "admin", label: t("systemAdmin"), href: "/admin", icon: ShieldCheck, active: true }];
  }
  if (!workspace.slug) {
    return signedIn ? [workspaceSwitcher(t)] : [];
  }
  const base = `/w/${workspace.slug}`;
  // Personal entries, then the workspace's own areas, then Projects (its list follows it), then Settings.
  return [
    { id: "home", label: t("home"), href: base, icon: Home, active: section === "home" || section === "dashboard" },
    { id: "day-plan", label: t("dayPlan"), href: `${base}/day-plan`, icon: CalendarClock, active: section === "day-plan" },
    { id: "todos", label: t("todos"), href: `${base}/todos`, icon: ListTodo, active: section === "todos" },
    ...(workspace.aiChat ? [{ id: "ai-chat", label: t("aiChat"), href: `${base}/chat`, icon: Cat, active: section === "chat" }] : []),
    // Meetings are workspace-level: their own rail item, no sidebar. The rail opens the calendar by default.
    {
      id: "meetings",
      label: t("meetings"),
      href: `${base}/meetings/calendar`,
      icon: Presentation,
      active: section === "meetings",
      heading: t("groupWorkspace"),
    },
    { id: "team", label: t("team"), href: `${base}/team-now`, icon: Users, active: section === "team" },
    { id: "reports", label: t("reports"), href: `${base}/reports`, icon: BarChart3, active: section === "reports" },
    { id: "wiki", label: t("wiki"), href: `${base}/wiki`, icon: FileText, active: section === "wiki" || section === "wiki-space" },
    {
      id: "projects",
      label: t("projects"),
      href: `${base}/projects`,
      icon: FolderKanban,
      active: isProjectSection(section) || section === "projects",
    },
    // Personal notes, help and settings sit at the foot, so their place does not depend on how many projects are listed.
    { id: "notes", label: t("notes"), href: "/notes", icon: NotebookPen, active: section === "notes", bottom: true },
    { id: "docs", label: t("documentation"), href: "/docs", icon: BookOpen, active: false, bottom: true },
    { id: "settings", label: t("settings"), href: `${base}/settings`, icon: Settings, active: section === "settings", bottom: true },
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
  /** The viewer leads the current project or owns the workspace; shows its Settings item. */
  canManageProject?: boolean;
  spaceKey?: string;
  accountPage?: string;
  settingsItem: string;
  adminPage: AdminPage;
  /** Active Notifications filter (`?filter=`). */
  notificationFilter?: NotificationFilter;
  /** Counts shown on the Notifications filters; absent until the shell has loaded them. */
  notificationCounts?: { unread: number; mentions: number; snoozed: number };
  /** Active Home view (`?view=`), defaulting to Assigned. */
  homeView?: HomeView;
  /** Counts shown on the Home views; absent until the shell has loaded them. */
  homeCounts?: HomeViewCounts;
  /** Active Reports view (`?view=`), defaulting to Aging WIP. */
  reportView?: ReportView;
  /** Current Reports filter query (without `view`), kept when switching report. */
  reportQuery?: string;
  /** Feedback list only: keeps status and sort when switching type. */
  feedbackQuery?: ListQuery;
};

/**
 * Context sidebar: only entries that belong to the current area; global destinations stay in the rail and top bar.
 * `null` means the area has no sidebar (Projects, Meetings, Search, people profiles), so the page gets the full width.
 */
export function sidebarFor({
  t,
  workspace,
  section,
  projectKey,
  triage,
  docs,
  canManageProject,
  spaceKey,
  accountPage,
  settingsItem,
  adminPage,
  notificationFilter = "all",
  notificationCounts,
  homeView,
  homeCounts,
  reportView,
  reportQuery,
  feedbackQuery,
}: SidebarInput): {
  title: string;
  titleKey?: string;
  items: SidebarItem[];
} | null {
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
        item("virus-scan", t("virusScanning"), "/admin/settings/virus-scan", ScanSearch),
        item("reactions", t("reactionSettings"), "/admin/settings/reactions", SmilePlus),
      ],
    };
  }
  if (isProjectSection(section)) {
    return {
      title: t("project"),
      titleKey: projectKey,
      items: projectSidebarItems({ t, workspaceSlug: workspace.slug, section, projectKey, triage, docs, canManageProject }),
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
  if (section === "notifications") {
    return {
      title: t("notifications"),
      items: notificationSidebarItems({ t, workspaceSlug: workspace.slug, filter: notificationFilter, counts: notificationCounts }),
    };
  }
  if (section === "feedback") {
    const kinds = [
      { id: "all", kind: undefined, label: t("allPosts"), icon: MessageSquare },
      { id: "bug", kind: "bug" as const, label: t("bugs"), icon: Bug },
      { id: "feature", kind: "feature" as const, label: t("features"), icon: Lightbulb },
    ];
    return {
      title: t("feedback"),
      items: kinds.map(({ kind, ...item }) => ({
        ...item,
        href: listHref({ status: feedbackQuery?.status, sort: feedbackQuery?.sort, kind }),
        active: Boolean(feedbackQuery) && feedbackQuery?.kind === kind,
      })),
    };
  }
  if (section === "home") return homeSidebar(t, workspace.slug, homeView, homeCounts);
  if (section === "reports") return reportsSidebar(t, workspace.slug, reportView, reportQuery);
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
    return { title: t("settings"), items: settingsSidebarItems({ t, workspaceSlug: workspace.slug, settingsItem }) };
  }
  // Projects and Search have no sidebar of their own yet (sections 4 and 7 of sidenav-rework.md):
  // those pages use the full width and the rail is the way around.
  return null;
}
