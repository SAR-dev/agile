"use client";

import { Bell, FileText, Home, KanbanSquare, Search } from "lucide-react";
import * as React from "react";
import { starredNavAction } from "@/app/actions/projects";
import { NotificationBell, type NotificationBellData } from "@/components/notifications/notification-bell";
import { AppShell, Rail, type RailItem, Sidebar, type SidebarItem, Topbar } from "@/components/shell/app-shell";
import { CommandCenter } from "@/components/shell/command-center";
import { MobileNav } from "@/components/shell/mobile-nav";
import { CURRENT_USER } from "@/lib/mock/data";
import { openCreate, openPalette } from "@/lib/shortcuts";

export type { NotificationBellData };

export type FrameSection =
  | "home"
  | "projects"
  | "search"
  | "notifications"
  | "board"
  | "backlog"
  | "issues"
  | "epics"
  | "sprints"
  | "sprint-report"
  | "project-settings"
  | "issue"
  | "wiki"
  | "wiki-space"
  | "settings"
  | "account";

interface AppFrameProps {
  workspace: { slug: string; name: string; initials: string; role?: "owner" | "member" };
  section: FrameSection;
  breadcrumb: string[];
  projectKey?: string;
  spaceKey?: string;
  /** Which account page is open (section "account" only); marks its sidebar item active. */
  accountPage?: "profile" | "security" | "notifications";
  sidebarItems?: SidebarItem[];
  /** Recent notifications for the top-bar bell; omitted on pages that have no data. */
  notifications?: NotificationBellData;
  children: React.ReactNode;
}

function railItems(workspace: AppFrameProps["workspace"], section: FrameSection, unread: boolean | undefined): RailItem[] {
  const base = `/w/${workspace.slug}`;
  const isProject = ["board", "backlog", "issues", "epics", "sprints", "sprint-report", "project-settings", "issue"].includes(section);
  return [
    { id: "home", label: "Home", href: base, icon: <Home />, active: section === "home" },
    { id: "issues", label: "Issues", href: `${base}/projects`, icon: <KanbanSquare />, active: isProject || section === "projects" },
    { id: "wiki", label: "Wiki", href: `${base}/wiki`, icon: <FileText />, active: section === "wiki" || section === "wiki-space" },
    {
      id: "notifications",
      label: "Notifications",
      href: `${base}/notifications`,
      icon: <Bell />,
      active: section === "notifications",
      dot: unread ?? section !== "notifications",
    },
    { id: "search", label: "Search", href: `${base}/search`, icon: <Search />, active: section === "search" },
  ];
}

function defaultSidebar({ workspace, section, projectKey, spaceKey, accountPage }: AppFrameProps): {
  title: string;
  titleKey?: string;
  items: SidebarItem[];
} {
  const base = `/w/${workspace.slug}`;
  if (["board", "backlog", "issues", "epics", "sprints", "sprint-report", "project-settings", "issue"].includes(section)) {
    const project = `${base}/p/${projectKey ?? "ENG"}`;
    return {
      title: "Project",
      titleKey: projectKey,
      items: [
        { id: "board", label: "Board", href: `${project}/board`, active: section === "board" },
        { id: "backlog", label: "Backlog", href: `${project}/backlog`, active: section === "backlog" },
        { id: "issues", label: "Issues", href: `${project}/issues`, active: section === "issues" },
        { id: "epics", label: "Epics", href: `${project}/epics`, active: section === "epics" },
        { id: "sprints", label: "Sprints", href: `${project}/sprints`, active: section === "sprints" || section === "sprint-report" },
        { id: "settings", label: "Project settings", href: `${project}/settings`, active: section === "project-settings" },
      ],
    };
  }
  if (section === "wiki" || section === "wiki-space") {
    return {
      title: "Wiki",
      items: [
        { id: "all", label: "All spaces", href: `${base}/wiki`, active: section === "wiki" },
        ...(spaceKey ? [{ id: "space", label: spaceKey, href: `${base}/wiki/${spaceKey}`, active: section === "wiki-space" }] : []),
        { id: "search", label: "Search wiki", href: `${base}/search`, active: false },
      ],
    };
  }
  if (section === "account") {
    return {
      title: "Account",
      items: [
        { id: "profile", label: "Profile", href: "/account/profile", active: accountPage === "profile" },
        { id: "security", label: "Security", href: "/account/security", active: accountPage === "security" },
        { id: "notifications", label: "Notifications", href: "/account/notifications", active: accountPage === "notifications" },
      ],
    };
  }
  if (section === "settings") {
    return {
      title: "Settings",
      items: [
        { id: "general", label: "General", href: `${base}/settings`, active: true },
        { id: "members", label: "Members", href: `${base}/settings/members` },
        { id: "invites", label: "Invites", href: `${base}/settings/invites` },
        { id: "ai", label: "AI settings", href: `${base}/settings/ai` },
        { id: "usage", label: "AI usage", href: `${base}/settings/ai/usage` },
        { id: "storage", label: "Storage", href: `${base}/settings/storage` },
      ],
    };
  }
  return {
    title: workspace.name,
    items: [
      { id: "home", label: "Home", href: base, active: section === "home" },
      { id: "projects", label: "Projects", href: `${base}/projects`, active: section === "projects" },
      { id: "search", label: "Search", href: `${base}/search`, active: section === "search" },
      { id: "notifications", label: "Notifications", href: `${base}/notifications`, active: section === "notifications" },
      { id: "settings", label: "Settings", href: `${base}/settings`, active: false },
    ],
  };
}

export function AppFrame(props: AppFrameProps) {
  const sidebar = defaultSidebar(props);
  const sidebarItems = props.sidebarItems ?? sidebar.items;
  const unread = (props.notifications?.unreadCount ?? 0) > 0;
  const [starred, setStarred] = React.useState<SidebarItem[]>([]);

  // Starred projects and spaces for the sidebar's STARRED section; loaded after
  // mount so a slow action never blocks the page shell.
  React.useEffect(() => {
    let cancelled = false;
    void starredNavAction({ ws: props.workspace.slug }).then((result) => {
      if (cancelled || !result.ok) return;
      setStarred(result.data.items.map((item) => ({ id: item.id, label: item.label, href: item.href, active: false })));
    });
    return () => {
      cancelled = true;
    };
  }, [props.workspace.slug]);

  return (
    <AppShell
      rail={
        <Rail
          workspaceInitials={props.workspace.initials}
          items={railItems(props.workspace, props.section, props.notifications ? unread : undefined)}
          user={CURRENT_USER}
          accountActive={props.section === "account"}
        />
      }
      sidebar={<Sidebar title={sidebar.title} titleKey={sidebar.titleKey} items={sidebarItems} starred={starred} />}
      mobileNav={<MobileNav title={sidebar.title} items={sidebarItems} />}
      topbar={
        <Topbar
          breadcrumb={props.breadcrumb}
          onSearch={openPalette}
          onCreate={openCreate}
          actions={props.notifications ? <NotificationBell data={props.notifications} /> : null}
        />
      }
    >
      {props.children}
      <CommandCenter ws={props.workspace.slug} />
    </AppShell>
  );
}
