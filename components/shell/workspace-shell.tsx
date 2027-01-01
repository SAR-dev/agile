"use client";

import { ArrowLeft, Folder, LayoutGrid, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { createPortal } from "react-dom";
import { notificationBellAction, notificationCountsAction } from "@/app/actions/notifications";
import { homeNavAction, myWorkspacesAction, projectNavAction } from "@/app/actions/project-nav";
import { NotificationBell, type NotificationBellData } from "@/components/notifications/notification-bell";
import { useNotificationStream } from "@/components/notifications/use-notification-stream";
import { AccountLogoutButton } from "@/components/shell/account-logout-button";
import { AppShell, Sidebar, Topbar } from "@/components/shell/app-shell";
import { CommandCenter } from "@/components/shell/command-center";
import { CreateMenu } from "@/components/shell/create-menu";
import { MobileNav } from "@/components/shell/mobile-nav";
import { isProjectSection, railItems, type ShellWorkspace, sidebarFor } from "@/components/shell/nav-items";
import { ProjectCard } from "@/components/shell/project-card";
import { Rail } from "@/components/shell/rail";
import {
  accountPageFromPath,
  adminPageFromPath,
  notificationFilterFromParam,
  projectKeyFromPath,
  sectionFromPath,
  settingsNavFromPath,
  spaceKeyFromPath,
} from "@/components/shell/shell-nav";
import { useStarredNav } from "@/components/shell/use-starred-nav";
import { UserMenu } from "@/components/shell/user-menu";
import { Button } from "@/components/ui/button";
import { PageTreeSkeleton } from "@/components/wiki/page-tree-skeleton";
import { parseListQuery } from "@/lib/feedback/query";
import { type HomeViewCounts, homeViewFromParam, reportViewFromParam } from "@/lib/nav/views";
import { NOTIFICATIONS_CHANGED } from "@/lib/notifications/client-events";
import { PROJECT_NAV_CHANGED } from "@/lib/projects/icons";
import { openPalette } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { TimezoneAlert } from "./timezone-alert";

export type { ShellWorkspace } from "@/components/shell/nav-items";

/** What a wiki space layout registers for the sidebar: the page tree, tagged with the space it belongs to. */
export type ShellPageTree = { spaceKey: string; node: React.ReactNode };

/** A `ticket` dock also collapses the rail and takes the place of any other dock. */
type DockKind = "panel" | "ticket";

type ShellStore = {
  breadcrumb: string[];
  setBreadcrumb: (items: string[]) => void;
  pageTree: ShellPageTree | null;
  setPageTree: (tree: ShellPageTree | null) => void;
  topbarSlot: HTMLElement | null;
  dockSlot: HTMLElement | null;
  /** Registers a mounted dock; returns its removal. */
  addDock: (kind: DockKind) => () => void;
  ticketDocked: boolean;
  fullSlot: HTMLElement | null;
  setFullScreen: (fullScreen: boolean) => void;
};

const ShellContext = React.createContext<ShellStore | null>(null);

/** Per-project shell data, kept across client navigations so the sidebar does not re-fetch or flicker. */
type ProjectNavData = {
  canManageProject: boolean;
  triageEnabled: boolean;
  triageCount: number;
  spaces: { key: string; name: string }[];
  sprint: { name: string; startDate: string | null; endDate: string | null } | null;
};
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
 * Hands the shell a page tree to draw in the sidebar. Rendered by `wiki/[space]/layout.tsx`
 * (which loads the tree once per space visit) and cleared again when the user leaves the space.
 * Same pattern as `ShellBreadcrumb`: the shell cannot receive props from a nested layout,
 * so the layout registers through context.
 */
export function ShellPageTreeSlot({ spaceKey, children }: { spaceKey: string; children: React.ReactNode }) {
  const store = React.useContext(ShellContext);
  const setPageTree = store?.setPageTree;
  useIsoLayoutEffect(() => {
    setPageTree?.({ spaceKey, node: children });
  }, [setPageTree, spaceKey, children]);
  useIsoLayoutEffect(() => () => setPageTree?.(null), [setPageTree]);
  return null;
}

/**
 * Draws its children in the top bar. A portal (not a registered node like the page tree),
 * so the children keep the context providers of the layout that renders them.
 */
export function ShellTopbarSlot({ children }: { children: React.ReactNode }) {
  const slot = React.useContext(ShellContext)?.topbarSlot;
  return slot ? createPortal(children, slot) : null;
}

/**
 * Draws its children as a right-hand column. While one is mounted the left
 * navigation is icon-only, so the page keeps its room.
 */
export function ShellDock({ kind = "panel", children }: { kind?: DockKind; children: React.ReactNode }) {
  const store = React.useContext(ShellContext);
  const addDock = store?.addDock;
  useIsoLayoutEffect(() => addDock?.(kind), [addDock, kind]);
  return store?.dockSlot ? createPortal(children, store.dockSlot) : null;
}

/** Whether there is a shell to dock into, and whether a ticket holds the dock. */
export function useShellDock() {
  const store = React.useContext(ShellContext);
  return { available: Boolean(store), ticketDocked: store?.ticketDocked ?? false };
}

/**
 * Draws its children over the content area. While one is mounted the sidebar and
 * page are hidden, not removed, so unsaved work on the page survives.
 */
export function ShellFullScreen({ children }: { children: React.ReactNode }) {
  const store = React.useContext(ShellContext);
  const setFullScreen = store?.setFullScreen;
  useIsoLayoutEffect(() => {
    const { href } = window.location;
    const top = window.scrollY;
    setFullScreen?.(true);
    return () => {
      setFullScreen?.(false);
      // Back on the same page, at the same place, once it is shown again.
      if (top > 0) window.requestAnimationFrame(() => window.location.href === href && window.scrollTo(0, top));
    };
  }, [setFullScreen]);
  return store?.fullSlot ? createPortal(children, store.fullSlot) : null;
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
  spaceProjects,
  timeZone,
}: {
  workspace: ShellWorkspace;
  user: { id: string; name: string; email?: string | null; avatarUrl?: string | null };
  children: React.ReactNode;
  /** Slug-less shells (admin, account) pass this explicitly; signed-out guests hide sign-out. */
  signedIn?: boolean;
  /** Wiki space key → linked project key, for the spaces and projects the viewer can see. */
  spaceProjects?: Record<string, string>;
  /** The timezone in the viewer's settings; signed-out shells leave it out. */
  timeZone?: string;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const t = useTranslations("nav");
  const common = useTranslations("common");
  const pathSection = sectionFromPath(pathname);
  const spaceKey = spaceKeyFromPath(pathname);
  // A linked space is its project's Docs: the rail, sidebar and mobile menu follow the project.
  const docsProjectKey = pathSection === "wiki-space" && spaceKey ? spaceProjects?.[spaceKey] : undefined;
  const section = docsProjectKey ? "docs" : pathSection;
  const projectKey = docsProjectKey ?? projectKeyFromPath(pathname);
  const accountPage = accountPageFromPath(pathname);
  const settingsItem = settingsNavFromPath(pathname);
  const adminPage = adminPageFromPath(pathname);
  const onNotifications = section === "notifications";
  const notificationFilter = notificationFilterFromParam(searchParams.get("filter"));
  const onHome = section === "home" || section === "dashboard";
  const homeView = homeViewFromParam(searchParams.get("view"));
  const reportView = reportViewFromParam(searchParams.get("view"));
  // Report filters survive switching report; `view` itself is replaced by the sidebar link.
  const reportQuery = new URLSearchParams([...searchParams.entries()].filter(([key]) => key !== "view")).toString();

  const [breadcrumb, setBreadcrumbState] = React.useState<string[]>([workspace.name]);
  const [bell, setBell] = React.useState<NotificationBellData | null>(null);
  const [projectNav, setProjectNav] = React.useState<ProjectNavData | null>(null);
  const [notificationCounts, setNotificationCounts] = React.useState<{ unread: number; mentions: number; snoozed: number } | undefined>();
  const [homeCounts, setHomeCounts] = React.useState<HomeViewCounts | undefined>();

  const setBreadcrumb = React.useCallback((items: string[]) => {
    setBreadcrumbState((prev) => (prev.join("\u0000") === items.join("\u0000") ? prev : items));
  }, []);
  const [pageTree, setPageTree] = React.useState<ShellPageTree | null>(null);
  const [topbarSlot, setTopbarSlot] = React.useState<HTMLElement | null>(null);
  const [dockSlot, setDockSlot] = React.useState<HTMLElement | null>(null);
  const [docks, setDocks] = React.useState<Record<DockKind, number>>({ panel: 0, ticket: 0 });
  const addDock = React.useCallback((kind: DockKind) => {
    setDocks((previous) => ({ ...previous, [kind]: previous[kind] + 1 }));
    return () => setDocks((previous) => ({ ...previous, [kind]: previous[kind] - 1 }));
  }, []);
  const ticketDocked = docks.ticket > 0;
  const docked = ticketDocked || docks.panel > 0;
  const [fullSlot, setFullSlot] = React.useState<HTMLElement | null>(null);
  const [fullScreen, setFullScreen] = React.useState(false);
  const store = React.useMemo(
    () => ({ breadcrumb, setBreadcrumb, pageTree, setPageTree, topbarSlot, dockSlot, addDock, ticketDocked, fullSlot, setFullScreen }),
    [breadcrumb, setBreadcrumb, pageTree, topbarSlot, dockSlot, addDock, ticketDocked, fullSlot],
  );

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
    // The Notifications filters show counts, so they refresh with the bell (SSE push or poll).
    if (!onNotifications) return;
    void notificationCountsAction({ ws: workspace.slug })
      .then((result) => {
        if (result.ok) setNotificationCounts(result.data);
      })
      .catch(() => undefined);
  }, [workspace.slug, onNotifications]);

  const { starred, icons, projects: railProjects, names: projectNames, loaded: projectsLoaded } = useStarredNav(workspace.slug);

  // The top-bar bell loads after the shell paints so a slow
  // action never delays first render. Empty slug = signed-out account page: no queries.
  // The bell then stays live: SSE pushes trigger a refetch, with a slow poll as fallback.
  React.useEffect(() => {
    if (!workspace.slug) return;
    loadBell();
    window.addEventListener(NOTIFICATIONS_CHANGED, loadBell);
    const poll = window.setInterval(loadBell, 60_000);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener(NOTIFICATIONS_CHANGED, loadBell);
    };
  }, [workspace.slug, loadBell]);

  const liveState = useNotificationStream(loadBell, Boolean(workspace.slug));

  // Home view badges load after first paint, like the bell and project counts.
  React.useEffect(() => {
    if (!workspace.slug || !onHome) return;
    let cancelled = false;
    void homeNavAction({ ws: workspace.slug })
      .then((result) => {
        if (!cancelled && result.ok) setHomeCounts(result.data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [workspace.slug, onHome]);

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

  const [myWorkspaces, setMyWorkspaces] = React.useState<{ id: string; slug: string; name: string }[]>([]);
  React.useEffect(() => {
    if (section !== "account" || !signedIn) return;
    let cancelled = false;
    void myWorkspacesAction()
      .then((result) => {
        if (!cancelled && result.ok) setMyWorkspaces(result.data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [section, signedIn]);

  const sidebar = sidebarFor({
    t,
    workspace,
    section,
    projectKey,
    triage: projectNav ? { enabled: projectNav.triageEnabled, count: projectNav.triageCount } : undefined,
    docs: projectNav?.spaces,
    canManageProject: projectNav?.canManageProject,
    spaceKey,
    accountPage,
    settingsItem,
    adminPage,
    notificationFilter,
    notificationCounts,
    homeView,
    homeCounts,
    reportView,
    reportQuery,
    // Only the list has an active type; a single post highlights nothing.
    feedbackQuery: pathname === "/feedback" ? parseListQuery(Object.fromEntries(searchParams)) : undefined,
    account: { userId: signedIn ? user?.id : undefined, workspaces: myWorkspaces, currentWorkspaceId: workspace.id },
  });
  const unread = (bell?.unreadCount ?? 0) > 0;
  const currentProject = icons.find((icon) => icon.projectKey === projectKey);
  // Starred entries follow the URL like every other item, and spaces get a folder icon (they used to show a letter).
  // A project sidebar offers no other wiki spaces to switch to.
  const listedStars = isProjectSection(section) ? starred.filter((item) => item.project) : starred;
  const starredItems = listedStars.map((item) => ({
    ...item,
    icon: item.project ? undefined : Folder,
    active: item.project
      ? item.project.projectKey === projectKey
      : Boolean(spaceKey) && item.href === `/w/${workspace.slug}/wiki/${spaceKey}`,
  }));

  // The wiki page tree shows on every route of a space. Until that space's layout has registered it
  // (it does after hydration) a skeleton holds the place, so the sidebar does not jump.
  const onSpaceRoute = pathSection === "wiki-space" && Boolean(spaceKey);
  const treeSlot = onSpaceRoute ? (
    pageTree && pageTree.spaceKey.toLowerCase() === spaceKey?.toLowerCase() ? (
      pageTree.node
    ) : (
      <PageTreeSkeleton />
    )
  ) : undefined;

  // The top bar names the workspace on its own, so the breadcrumb starts at the project (or page).
  const trail = workspace.slug && breadcrumb[0] === workspace.name ? breadcrumb.slice(1) : breadcrumb;

  // The feedback board has one navigation column, with the account menu at the foot of the sidebar.
  const feedback = section === "feedback";
  const merged = feedback;
  // System admins manage every workspace, so the title tile names the area and opens nothing.
  const adminHeader = (variant: "sidebar" | "panel") =>
    section === "admin" ? (
      <div
        title={workspace.name}
        className={
          variant === "sidebar"
            ? "flex h-9 w-full shrink-0 items-center gap-2 rounded-xl bg-card px-2.5 shadow-sm side-narrow:size-8 side-narrow:justify-center side-narrow:px-0"
            : "flex h-10 shrink-0 items-center gap-2 rounded-lg border border-border bg-card px-2.5"
        }
      >
        <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-primary" />
        <span className={variant === "sidebar" ? "truncate text-sm font-semibold side-narrow:sr-only" : "truncate text-sm font-semibold"}>
          {workspace.name}
        </span>
      </div>
    ) : undefined;
  // The board belongs to no workspace, so its sidebar leads back to the app. `/` picks the right place per user.
  const feedbackHeader = (variant: "sidebar" | "panel") => (
    <div className="mb-2.5 flex w-full shrink-0 flex-col gap-2.5 side-narrow:items-center">
      <Link
        href="/"
        title={t("backToApp")}
        className={cn(
          "flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 text-sm font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
          variant === "sidebar" ? "h-9 side-narrow:size-8 side-narrow:justify-center side-narrow:px-0" : "h-10",
        )}
      >
        <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
        <span className={variant === "sidebar" ? "truncate side-narrow:sr-only" : "truncate"}>{t("backToApp")}</span>
      </Link>
      {variant === "sidebar" ? <div className="px-2 text-base font-semibold side-narrow:hidden">{t("feedback")}</div> : null}
    </div>
  );
  const projectHeader =
    sidebar?.titleKey && projectKey ? (
      <ProjectCard name={projectNames[projectKey] ?? projectKey} current={currentProject} sprint={projectNav?.sprint} />
    ) : undefined;
  const header = feedback ? feedbackHeader : adminHeader;
  const accountFooter = section === "account" && signedIn ? <AccountLogoutButton /> : undefined;
  const footer = (variant: "sidebar" | "panel") =>
    accountFooter ?? (merged && signedIn ? <UserMenu user={user} variant={variant} /> : undefined);

  return (
    <ShellContext.Provider value={store}>
      <AppShell
        rail={
          merged ? null : (
            <Rail
              items={railItems(t, workspace, section, unread, signedIn)}
              projects={railProjects
                .filter((project) => project.starred)
                .map((project) => ({
                  ...project,
                  href: `/w/${workspace.slug}/p/${project.projectKey}/board`,
                  active: project.projectKey === projectKey,
                }))}
              user={user}
              signedIn={signedIn}
              collapsed={docked}
            />
          )
        }
        sidebar={
          sidebar ? (
            <Sidebar
              title={sidebar.title}
              items={sidebar.items}
              // Starred projects live in the rail; only starred wiki spaces stay in the context sidebar.
              starred={isProjectSection(section) ? [] : starredItems.filter((item) => !item.project)}
              tree={treeSlot}
              footer={footer("sidebar")}
              header={projectHeader ?? header("sidebar")}
              collapsed={docked}
            />
          ) : null
        }
        mobileNav={
          sidebar ? (
            <MobileNav
              title={sidebar.title}
              items={sidebar.items}
              starred={starredItems}
              footer={footer("panel")}
              header={header("panel")}
            />
          ) : null
        }
        dock={<div ref={setDockSlot} className="contents" />}
        fullScreen={fullScreen}
        fullScreenSlot={
          <div
            ref={setFullSlot}
            className={fullScreen ? "flex h-[calc(100dvh-44px-var(--banner-height))] min-h-0 overflow-hidden rounded-tl-2xl" : "hidden"}
          />
        }
        topbar={
          <Topbar
            compact={docked}
            breadcrumb={trail}
            breadcrumbProject={currentProject}
            brand={
              workspace.slug
                ? { label: workspace.name, href: `/w/${workspace.slug}` }
                : section === "admin"
                  ? { label: common("appName"), href: "/admin" }
                  : undefined
            }
            homeHref={workspace.slug ? undefined : feedback ? "/feedback" : "/"}
            onSearch={workspace.slug ? openPalette : undefined}
            createMenu={
              workspace.slug && workspace.id ? (
                <CreateMenu workspaceId={workspace.id} workspaceSlug={workspace.slug} projectKey={projectKey} compact={docked} />
              ) : null
            }
            actions={
              feedback ? (
                // Phones hide the sidebar, so the way back and the account menu sit in the top bar.
                <div className="flex items-center gap-1 md:hidden">
                  <Button asChild variant="ghost" size="icon">
                    <Link href="/" aria-label={t("backToApp")}>
                      <ArrowLeft aria-hidden="true" className="size-4" />
                    </Link>
                  </Button>
                  <UserMenu user={user} />
                </div>
              ) : (
                <>
                  {docsProjectKey ? (
                    <Button asChild variant="secondary" size="sm" className="max-sm:size-8 max-sm:px-0">
                      <Link href={`/w/${workspace.slug}/wiki`}>
                        <LayoutGrid aria-hidden="true" className="size-4" />
                        <span className="max-sm:sr-only">{t("allSpaces")}</span>
                      </Link>
                    </Button>
                  ) : null}
                  <div ref={setTopbarSlot} className="contents" />
                  <NotificationBell
                    data={bell ?? { unreadCount: 0, items: [], href: workspace.slug ? `/w/${workspace.slug}/notifications` : "/w" }}
                    live={workspace.slug ? liveState : undefined}
                  />
                </>
              )
            }
          />
        }
      >
        {timeZone ? <TimezoneAlert timeZone={timeZone} /> : null}
        {children}
        <CommandCenter ws={workspace.slug} />
      </AppShell>
    </ShellContext.Provider>
  );
}
