"use client";

import { Bell, FileText, Home, KanbanSquare, Search } from "lucide-react";
import { usePathname } from "next/navigation";
import * as React from "react";
import { notificationBellAction } from "@/app/actions/notifications";
import { starredNavAction } from "@/app/actions/projects";
import { NotificationBell, type NotificationBellData } from "@/components/notifications/notification-bell";
import { AppShell, Rail, type RailItem, Sidebar, type SidebarItem, Topbar } from "@/components/shell/app-shell";
import { CommandCenter } from "@/components/shell/command-center";
import { MobileNav } from "@/components/shell/mobile-nav";
import {
  accountPageFromPath,
  type FrameSection,
  projectKeyFromPath,
  sectionFromPath,
  settingsNavFromPath,
  spaceKeyFromPath,
} from "@/components/shell/shell-nav";
import { openCreate, openPalette } from "@/lib/shortcuts";

export type ShellWorkspace = { slug: string; name: string; initials: string; role?: "owner" | "member" };

type ShellStore = { breadcrumb: string[]; setBreadcrumb: (items: string[]) => void };

const ShellContext = React.createContext<ShellStore | null>(null);

// `useLayoutEffect` warns during SSR; the browser-only pick keeps the breadcrumb in
// the first painted frame without a server warning.
const useIsoLayoutEffect = typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/**
 * First child of every page: tells the shared top bar what to show. The shell itself
 * lives in `app/w/[ws]/layout.tsx`, so this only carries the part the URL cannot know —
 * page, sprint and space titles.
 */
export function ShellBreadcrumb({ items }: { items: string[] }) {
  const store = React.useContext(ShellContext);
  const key = items.join("\u0000");
  const itemsRef = React.useRef(items);
  itemsRef.current = items;
  useIsoLayoutEffect(() => {
    store?.setBreadcrumb(itemsRef.current);
  }, [store, key]);
  return null;
}

function railItems(workspace: ShellWorkspace, section: FrameSection, unread: boolean): RailItem[] {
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
      dot: unread,
    },
    { id: "search", label: "Search", href: `${base}/search`, icon: <Search />, active: section === "search" },
  ];
}

function sidebarFor({
  workspace,
  section,
  projectKey,
  spaceKey,
  accountPage,
  settingsItem,
}: {
  workspace: ShellWorkspace;
  section: FrameSection;
  projectKey?: string;
  spaceKey?: string;
  accountPage?: string;
  settingsItem: string;
}): { title: string; titleKey?: string; items: SidebarItem[] } {
  const base = `/w/${workspace.slug}`;
  if (["board", "backlog", "issues", "epics", "sprints", "sprint-report", "project-settings", "issue"].includes(section)) {
    const project = `${base}/p/${projectKey ?? ""}`;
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
    const item = (id: string, label: string, href: string) => ({ id, label, href, active: settingsItem === id });
    return {
      title: "Settings",
      items: [
        item("general", "General", `${base}/settings`),
        item("members", "Members", `${base}/settings/members`),
        item("invites", "Invites", `${base}/settings/invites`),
        item("ai", "AI settings", `${base}/settings/ai`),
        item("usage", "AI usage", `${base}/settings/ai/usage`),
        item("storage", "Storage", `${base}/settings/storage`),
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

/**
 * The app shell for one workspace: rail, sidebar, top bar and the command palette.
 * Rendered by `app/w/[ws]/layout.tsx` (and `app/account/layout.tsx`), so it survives
 * navigation — only the content behind it changes.
 */
export function WorkspaceShell({
  workspace,
  user,
  children,
}: {
  workspace: ShellWorkspace;
  user: { id: string; name: string };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const section = sectionFromPath(pathname);
  const projectKey = projectKeyFromPath(pathname);
  const spaceKey = spaceKeyFromPath(pathname);
  const accountPage = accountPageFromPath(pathname);
  const settingsItem = settingsNavFromPath(pathname);

  const [breadcrumb, setBreadcrumbState] = React.useState<string[]>([workspace.name]);
  const [starred, setStarred] = React.useState<SidebarItem[]>([]);
  const [bell, setBell] = React.useState<NotificationBellData | null>(null);

  const setBreadcrumb = React.useCallback((items: string[]) => {
    setBreadcrumbState((prev) => (prev.join("\u0000") === items.join("\u0000") ? prev : items));
  }, []);
  const store = React.useMemo(() => ({ breadcrumb, setBreadcrumb }), [breadcrumb, setBreadcrumb]);

  // Sidebar STARRED section and the top-bar bell load after the shell paints so a slow
  // action never delays first render. Empty slug = signed-out account page: no queries.
  React.useEffect(() => {
    if (!workspace.slug) return;
    let cancelled = false;
    void starredNavAction({ ws: workspace.slug }).then((result) => {
      if (cancelled || !result.ok) return;
      setStarred(result.data.items.map((item) => ({ id: item.id, label: item.label, href: item.href, active: false })));
    });
    void notificationBellAction({ ws: workspace.slug }).then((result) => {
      if (cancelled || !result.ok) return;
      setBell(result.data);
    });
    return () => {
      cancelled = true;
    };
  }, [workspace.slug]);

  const sidebar = sidebarFor({ workspace, section, projectKey, spaceKey, accountPage, settingsItem });
  const unread = (bell?.unreadCount ?? 0) > 0;

  return (
    <ShellContext.Provider value={store}>
      <AppShell
        rail={
          <Rail
            workspaceInitials={workspace.initials}
            items={railItems(workspace, section, unread)}
            user={user}
            accountActive={section === "account"}
          />
        }
        sidebar={<Sidebar title={sidebar.title} titleKey={sidebar.titleKey} items={sidebar.items} starred={starred} />}
        mobileNav={<MobileNav title={sidebar.title} items={sidebar.items} />}
        topbar={
          <Topbar
            breadcrumb={breadcrumb}
            onSearch={openPalette}
            onCreate={openCreate}
            actions={<NotificationBell data={bell ?? { unreadCount: 0, items: [], href: `/w/${workspace.slug}/notifications` }} />}
          />
        }
      >
        {children}
        <CommandCenter ws={workspace.slug} />
      </AppShell>
    </ShellContext.Provider>
  );
}
