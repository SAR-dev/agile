"use client";

import { Folder } from "lucide-react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { notificationBellAction } from "@/app/actions/notifications";
import { projectNavAction, starredNavAction } from "@/app/actions/project-nav";
import { NotificationBell, type NotificationBellData } from "@/components/notifications/notification-bell";
import { useNotificationStream } from "@/components/notifications/use-notification-stream";
import { ProjectIcon } from "@/components/projects/project-icon";
import { AppShell, Rail, Sidebar, Topbar } from "@/components/shell/app-shell";
import { CommandCenter } from "@/components/shell/command-center";
import { MobileNav } from "@/components/shell/mobile-nav";
import { railItems, type ShellWorkspace, type SidebarItem, sidebarFor } from "@/components/shell/nav-items";
import { ProjectSwitcher, type SwitcherProject } from "@/components/shell/project-switcher";
import {
  accountPageFromPath,
  adminPageFromPath,
  projectKeyFromPath,
  sectionFromPath,
  settingsNavFromPath,
  spaceKeyFromPath,
} from "@/components/shell/shell-nav";
import { SignOutButton } from "@/components/shell/sign-out-button";
import { PROJECT_ICONS_CHANGED, PROJECT_NAV_CHANGED, type ProjectIconData } from "@/lib/projects/icons";
import { openCreate, openPalette } from "@/lib/shortcuts";

export type { ShellWorkspace } from "@/components/shell/nav-items";

type ShellStore = { breadcrumb: string[]; setBreadcrumb: (items: string[]) => void };

const ShellContext = React.createContext<ShellStore | null>(null);

/** Per-project shell data, kept across client navigations so the sidebar does not re-fetch or flicker. */
type ProjectNavData = { triageEnabled: boolean; triageCount: number; spaces: { key: string; name: string }[] };
const projectNavCache = new Map<string, ProjectNavData>();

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
  user: { id: string; name: string; avatarUrl?: string | null };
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
  const [switcherProjects, setSwitcherProjects] = React.useState<SwitcherProject[]>([]);
  const [bell, setBell] = React.useState<NotificationBellData | null>(null);
  const [projectNav, setProjectNav] = React.useState<ProjectNavData | null>(null);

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
          setSwitcherProjects(result.data.projects);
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

  // Triage is only a sidebar destination when the project enables it. Cached per project, so
  // returning to one is instant; the settings form fires PROJECT_NAV_CHANGED to force a reload.
  React.useEffect(() => {
    if (!workspace.slug || !projectKey) {
      setProjectNav(null);
      return;
    }
    const cacheKey = `${workspace.slug}:${projectKey}`;
    let cancelled = false;
    const load = (force = false) => {
      if (force) projectNavCache.delete(cacheKey);
      const cached = projectNavCache.get(cacheKey);
      if (cached) {
        setProjectNav(cached);
        return;
      }
      setProjectNav(null);
      void projectNavAction({ ws: workspace.slug, projectKey })
        .then((result) => {
          if (cancelled || !result.ok) return;
          projectNavCache.set(cacheKey, result.data);
          setProjectNav(result.data);
        })
        .catch(() => undefined);
    };
    load();
    const onChanged = () => load(true);
    window.addEventListener(PROJECT_NAV_CHANGED, onChanged);
    return () => {
      cancelled = true;
      window.removeEventListener(PROJECT_NAV_CHANGED, onChanged);
    };
  }, [workspace.slug, projectKey]);

  const sidebar = sidebarFor({
    t,
    workspace,
    section,
    projectKey,
    triage: projectNav ? { enabled: projectNav.triageEnabled, count: projectNav.triageCount } : undefined,
    docs: projectNav?.spaces,
    spaceKey,
    accountPage,
    settingsItem,
    adminPage,
  });
  const unread = (bell?.unreadCount ?? 0) > 0;
  const currentProject = icons.find((icon) => icon.projectKey === projectKey);
  // Starred entries follow the URL like every other item, and spaces get a folder icon (they used to show a letter).
  const starredItems = starred.map((item) => ({
    ...item,
    icon: item.project ? undefined : Folder,
    active: item.project
      ? item.project.projectKey === projectKey
      : Boolean(spaceKey) && item.href === `/w/${workspace.slug}/wiki/${spaceKey}`,
  }));

  return (
    <ShellContext.Provider value={store}>
      <AppShell
        rail={
          <Rail
            workspaceInitials={workspace.initials}
            workspaceName={workspace.name}
            items={railItems(t, workspace, section, unread, signedIn)}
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
            titleMenu={
              projectKey && switcherProjects.length ? (
                <ProjectSwitcher workspaceSlug={workspace.slug} currentKey={projectKey} projects={switcherProjects} />
              ) : undefined
            }
            items={sidebar.items}
            starred={starredItems}
          />
        }
        mobileNav={<MobileNav title={sidebar.title} items={sidebar.items} starred={starredItems} />}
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
