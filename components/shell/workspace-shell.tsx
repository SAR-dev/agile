"use client";

import { Bell, Building2, FileText, Home, KanbanSquare, Search, ShieldCheck } from "lucide-react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { notificationBellAction } from "@/app/actions/notifications";
import { starredNavAction } from "@/app/actions/projects";
import { NotificationBell, type NotificationBellData } from "@/components/notifications/notification-bell";
import { useNotificationStream } from "@/components/notifications/use-notification-stream";
import { ProjectIcon } from "@/components/projects/project-icon";
import { AppShell, Rail, type RailItem, Sidebar, type SidebarItem, Topbar } from "@/components/shell/app-shell";
import { CommandCenter } from "@/components/shell/command-center";
import { MobileNav } from "@/components/shell/mobile-nav";
import {
  type AdminPage,
  accountPageFromPath,
  adminPageFromPath,
  type FrameSection,
  projectKeyFromPath,
  sectionFromPath,
  settingsNavFromPath,
  spaceKeyFromPath,
} from "@/components/shell/shell-nav";
import { SignOutButton } from "@/components/shell/sign-out-button";
import { PROJECT_ICONS_CHANGED, type ProjectIconData } from "@/lib/projects/icons";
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

type NavT = (key: string) => string;

function railItems(t: NavT, workspace: ShellWorkspace, section: FrameSection, unread: boolean): RailItem[] {
  // System admin pages are instance-wide: the rail points back to the workspace list, not one workspace.
  if (section === "admin") {
    return [
      { id: "workspaces", label: t("yourWorkspaces"), href: "/w", icon: <Home />, active: false },
      { id: "admin", label: t("systemAdmin"), href: "/admin", icon: <ShieldCheck />, active: true },
    ];
  }
  const base = `/w/${workspace.slug}`;
  const isProject = [
    "board",
    "backlog",
    "issues",
    "epics",
    "sprints",
    "sprint-report",
    "roadmap",
    "baselines",
    "project-settings",
    "issue",
  ].includes(section);
  return [
    { id: "workspaces", label: t("workspaces"), href: "/w", icon: <Building2 />, active: false },
    { id: "home", label: t("home"), href: base, icon: <Home />, active: section === "home" },
    { id: "issues", label: t("issues"), href: `${base}/projects`, icon: <KanbanSquare />, active: isProject || section === "projects" },
    { id: "wiki", label: t("wiki"), href: `${base}/wiki`, icon: <FileText />, active: section === "wiki" || section === "wiki-space" },
    {
      id: "notifications",
      label: t("notifications"),
      href: `${base}/notifications`,
      icon: <Bell />,
      active: section === "notifications",
      dot: unread,
    },
    { id: "search", label: t("search"), href: `${base}/search`, icon: <Search />, active: section === "search" },
  ];
}

function sidebarFor({
  t,
  workspace,
  section,
  projectKey,
  spaceKey,
  accountPage,
  settingsItem,
  adminPage,
}: {
  t: NavT;
  workspace: ShellWorkspace;
  section: FrameSection;
  projectKey?: string;
  spaceKey?: string;
  accountPage?: string;
  settingsItem: string;
  adminPage: AdminPage;
}): { title: string; titleKey?: string; items: SidebarItem[] } {
  const base = `/w/${workspace.slug}`;
  if (section === "admin") {
    const item = (id: AdminPage, label: string, href: string) => ({ id, label, href, active: adminPage === id });
    return {
      title: t("systemAdmin"),
      items: [
        item("overview", t("overview"), "/admin"),
        item("users", t("users"), "/admin/users"),
        item("workspaces", t("workspaces"), "/admin/workspaces"),
        item("activity", t("activity"), "/admin/activity"),
        item("health", t("health"), "/admin/health"),
        item("audit", t("auditLog"), "/admin/audit"),
        item("announcements", t("announcements"), "/admin/announcements"),
        item("settings", t("imageSettings"), "/admin/settings/images"),
      ],
    };
  }
  if (
    ["board", "backlog", "issues", "epics", "sprints", "sprint-report", "roadmap", "baselines", "project-settings", "issue"].includes(
      section,
    )
  ) {
    const project = `${base}/p/${projectKey ?? ""}`;
    return {
      title: t("project"),
      titleKey: projectKey,
      items: [
        { id: "board", label: t("board"), href: `${project}/board`, active: section === "board" },
        { id: "backlog", label: t("backlog"), href: `${project}/backlog`, active: section === "backlog" },
        { id: "issues", label: t("issues"), href: `${project}/issues`, active: section === "issues" },
        { id: "epics", label: t("epics"), href: `${project}/epics`, active: section === "epics" },
        { id: "sprints", label: t("sprints"), href: `${project}/sprints`, active: section === "sprints" || section === "sprint-report" },
        { id: "roadmap", label: t("roadmap"), href: `${project}/roadmap`, active: section === "roadmap" },
        { id: "baselines", label: t("baselines"), href: `${project}/baselines`, active: section === "baselines" },
        { id: "settings", label: t("projectSettings"), href: `${project}/settings`, active: section === "project-settings" },
      ],
    };
  }
  if (section === "wiki" || section === "wiki-space") {
    return {
      title: t("wiki"),
      items: [
        { id: "all", label: t("allSpaces"), href: `${base}/wiki`, active: section === "wiki" },
        ...(spaceKey ? [{ id: "space", label: spaceKey, href: `${base}/wiki/${spaceKey}`, active: section === "wiki-space" }] : []),
        { id: "search", label: t("searchWiki"), href: `${base}/search`, active: false },
      ],
    };
  }
  if (section === "account") {
    return {
      title: t("account"),
      items: [
        { id: "profile", label: t("profile"), href: "/account/profile", active: accountPage === "profile" },
        { id: "security", label: t("security"), href: "/account/security", active: accountPage === "security" },
        { id: "workspaces", label: t("workspaces"), href: "/account/workspaces", active: accountPage === "workspaces" },
        { id: "notifications", label: t("notifications"), href: "/account/notifications", active: accountPage === "notifications" },
      ],
    };
  }
  if (section === "settings") {
    const item = (id: string, label: string, href: string) => ({ id, label, href, active: settingsItem === id });
    return {
      title: t("settings"),
      items: [
        item("workspace", t("backToWorkspace"), base),
        item("general", t("general"), `${base}/settings`),
        item("members", t("members"), `${base}/settings/members`),
        item("invites", t("invites"), `${base}/settings/invites`),
        item("statuses", t("statuses"), `${base}/settings/statuses`),
        item("types", t("types"), `${base}/settings/types`),
        item("tokens", t("tokens"), `${base}/settings/tokens`),
        item("webhooks", t("webhooks"), `${base}/settings/webhooks`),
        item("automations", t("automations"), `${base}/settings/automations`),
        item("storage", t("storage"), `${base}/settings/storage`),
        item("ai", t("ai"), `${base}/settings/ai`),
      ],
    };
  }
  return {
    title: workspace.name,
    items: [
      { id: "home", label: t("home"), href: base, active: section === "home" },
      { id: "dashboard", label: t("dashboard"), href: `${base}/dashboard`, active: section === "dashboard" },
      { id: "projects", label: t("projects"), href: `${base}/projects`, active: section === "projects" },
      { id: "search", label: t("search"), href: `${base}/search`, active: section === "search" },
      { id: "notifications", label: t("notifications"), href: `${base}/notifications`, active: section === "notifications" },
      { id: "settings", label: t("settings"), href: `${base}/settings`, active: false },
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
  signedIn = Boolean(workspace.slug),
}: {
  workspace: ShellWorkspace;
  user: { id: string; name: string };
  children: React.ReactNode;
  /** Slug-less shells (admin, account) pass this explicitly; signed-out guests hide sign-out. */
  signedIn?: boolean;
}) {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const section = sectionFromPath(pathname);
  const projectKey = projectKeyFromPath(pathname);
  const spaceKey = spaceKeyFromPath(pathname);
  const accountPage = accountPageFromPath(pathname);
  const settingsItem = settingsNavFromPath(pathname);
  const adminPage = adminPageFromPath(pathname);

  const [breadcrumb, setBreadcrumbState] = React.useState<string[]>([workspace.name]);
  const [starred, setStarred] = React.useState<SidebarItem[]>([]);
  const [icons, setIcons] = React.useState<ProjectIconData[]>([]);
  const [bell, setBell] = React.useState<NotificationBellData | null>(null);

  const setBreadcrumb = React.useCallback((items: string[]) => {
    setBreadcrumbState((prev) => (prev.join("\u0000") === items.join("\u0000") ? prev : items));
  }, []);
  const store = React.useMemo(() => ({ breadcrumb, setBreadcrumb }), [breadcrumb, setBreadcrumb]);

  const loadBell = React.useCallback(() => {
    if (!workspace.slug) return;
    // Background poll/SSE refresh: a failure keeps the last known count and
    // the next poll retries — no toast for a non-user-triggered load, but
    // the rejection must not surface as an unhandled promise.
    void notificationBellAction({ ws: workspace.slug })
      .then((result) => {
        if (result.ok) setBell(result.data);
      })
      .catch(() => undefined);
  }, [workspace.slug]);

  // Sidebar STARRED section and the top-bar bell load after the shell paints so a slow
  // action never delays first render. Empty slug = signed-out account page: no queries.
  // The bell then stays live: SSE pushes trigger a refetch, with a slow poll as fallback.
  React.useEffect(() => {
    if (!workspace.slug) return;
    let cancelled = false;
    const loadNav = () =>
      void starredNavAction({ ws: workspace.slug })
        .then((result) => {
          if (cancelled || !result.ok) return;
          setStarred(
            result.data.items.map((item) => ({ id: item.id, label: item.label, href: item.href, project: item.project, active: false })),
          );
          setIcons(result.data.icons);
        })
        .catch(() => undefined);
    loadNav();
    window.addEventListener(PROJECT_ICONS_CHANGED, loadNav);
    loadBell();
    const poll = window.setInterval(loadBell, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(poll);
      window.removeEventListener(PROJECT_ICONS_CHANGED, loadNav);
    };
  }, [workspace.slug, loadBell]);

  const liveState = useNotificationStream(loadBell, Boolean(workspace.slug));

  const sidebar = sidebarFor({ t, workspace, section, projectKey, spaceKey, accountPage, settingsItem, adminPage });
  const unread = (bell?.unreadCount ?? 0) > 0;
  const currentProject = icons.find((icon) => icon.projectKey === projectKey);

  return (
    <ShellContext.Provider value={store}>
      <AppShell
        rail={
          <Rail
            workspaceInitials={workspace.initials}
            items={railItems(t, workspace, section, unread)}
            user={user}
            accountActive={section === "account"}
            workspaceHref={workspace.slug ? `/w/${workspace.slug}` : undefined}
          />
        }
        sidebar={
          <Sidebar
            title={sidebar.title}
            titleKey={sidebar.titleKey}
            titleIcon={sidebar.titleKey && currentProject ? <ProjectIcon {...currentProject} /> : null}
            items={sidebar.items}
            starred={starred}
          />
        }
        mobileNav={<MobileNav title={sidebar.title} items={sidebar.items} />}
        topbar={
          <Topbar
            breadcrumb={breadcrumb}
            breadcrumbProject={currentProject}
            homeHref={workspace.slug ? `/w/${workspace.slug}` : undefined}
            onSearch={workspace.slug ? openPalette : undefined}
            onCreate={workspace.slug ? openCreate : undefined}
            actions={
              <>
                <NotificationBell
                  data={bell ?? { unreadCount: 0, items: [], href: workspace.slug ? `/w/${workspace.slug}/notifications` : "/w" }}
                  live={workspace.slug ? liveState : undefined}
                />
                {signedIn ? <SignOutButton /> : null}
              </>
            }
          />
        }
      >
        {children}
        <CommandCenter ws={workspace.slug} />
      </AppShell>
    </ShellContext.Provider>
  );
}
