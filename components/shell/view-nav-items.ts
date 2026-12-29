import {
  Activity,
  BarChart3,
  Bookmark,
  CircleDot,
  Clock,
  Eye,
  GitBranch,
  Hourglass,
  LineChart,
  MessageSquare,
  Scale,
  Star,
  Target,
  Timer,
  Users,
} from "lucide-react";
import type { NavT, SidebarItem } from "@/components/shell/nav-items";
import {
  DEFAULT_HOME_VIEW,
  DEFAULT_REPORT_VIEW,
  HOME_VIEWS,
  type HomeView,
  type HomeViewCounts,
  REPORT_VIEWS,
  type ReportView,
} from "@/lib/nav/views";

/** Counts for the Home view list; the mentions entry uses a red dot instead of a number. */
export type { HomeViewCounts };

const HOME_LABEL_KEYS: Record<HomeView, string> = {
  assigned: "homeViewAssigned",
  watching: "homeViewWatching",
  mentions: "homeViewMentions",
  sprints: "homeViewSprints",
  recent: "homeViewRecent",
  starred: "homeViewStarred",
  activity: "homeViewActivity",
  saved: "homeViewSaved",
};

const HOME_ICONS: Record<HomeView, SidebarItem["icon"]> = {
  assigned: CircleDot,
  watching: Eye,
  mentions: MessageSquare,
  sprints: Timer,
  recent: Clock,
  starred: Star,
  activity: Activity,
  saved: Bookmark,
};

/** Home's view list: one entry per section of the merged Home page (section 7). */
export function homeViewNavItems({
  t,
  workspaceSlug,
  view,
  counts,
}: {
  t: NavT;
  workspaceSlug: string;
  view: HomeView;
  counts?: HomeViewCounts;
}): SidebarItem[] {
  return HOME_VIEWS.map((id) => ({
    id,
    label: t(HOME_LABEL_KEYS[id]),
    href: `/w/${workspaceSlug}?view=${id}`,
    icon: HOME_ICONS[id],
    active: view === id,
    badge: counts?.[id] || undefined,
    dot: id === "mentions" && counts?.mentionsUnread,
  }));
}

/** Home's sidebar: the view list with badges (section 7). */
export function homeSidebar(t: NavT, workspaceSlug: string, view?: HomeView, counts?: HomeViewCounts) {
  return { title: t("home"), items: homeViewNavItems({ t, workspaceSlug, view: view ?? DEFAULT_HOME_VIEW, counts }) };
}

/** Reports' sidebar: the grouped report list, keeping the current filters. */
export function reportsSidebar(t: NavT, workspaceSlug: string, view?: ReportView, query?: string) {
  return {
    title: t("reports"),
    items: reportViewNavItems({ t, basePath: `/w/${workspaceSlug}/reports`, view: view ?? DEFAULT_REPORT_VIEW, query }),
  };
}

const REPORT_LABEL_KEYS: Record<ReportView, string> = {
  aging: "reportViewAging",
  cycle: "reportViewCycle",
  "time-in-status": "reportViewTimeInStatus",
  "created-resolved": "reportViewCreatedResolved",
  throughput: "reportViewThroughput",
  workload: "reportViewWorkload",
  "sprint-commitment": "reportViewSprintCommitment",
  "estimate-accuracy": "reportViewEstimateAccuracy",
};

const REPORT_ICONS: Record<ReportView, SidebarItem["icon"]> = {
  aging: Hourglass,
  cycle: GitBranch,
  "time-in-status": Clock,
  "created-resolved": LineChart,
  throughput: BarChart3,
  workload: Users,
  "sprint-commitment": Target,
  "estimate-accuracy": Scale,
};

/** The report view list, grouped Flow / Team / Plan, keeping the current filter query. */
export function reportViewNavItems({
  t,
  basePath,
  view,
  query,
}: {
  t: NavT;
  /** The Reports page the entries link to (workspace or project). */
  basePath: string;
  view: ReportView;
  query?: string;
}): SidebarItem[] {
  const suffix = query ? `&${query}` : "";
  return REPORT_VIEWS.map(({ id, group }) => ({
    id: `report:${id}`,
    label: t(REPORT_LABEL_KEYS[id]),
    href: `${basePath}?view=${id}${suffix}`,
    icon: REPORT_ICONS[id],
    active: view === id,
    group,
  }));
}
