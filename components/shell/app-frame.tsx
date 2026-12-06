"use client";

import { Bell, Check, FileText, Home, KanbanSquare, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type * as React from "react";
import { toast } from "sonner";
import { markAllNotificationsReadAction, markNotificationReadAction } from "@/app/actions/notifications";
import { AppShell, Rail, type RailItem, Sidebar, type SidebarItem, Topbar } from "@/components/shell/app-shell";
import { MobileNav } from "@/components/shell/mobile-nav";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CURRENT_USER } from "@/lib/mock/data";
import type { NotificationView } from "@/lib/notifications/types";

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

export type NotificationBellData = {
  unreadCount: number;
  items: NotificationView[];
  href: string;
  /** Present when the caller can authorize mark-read against a workspace. */
  workspaceId?: string;
};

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

const BELL_ACTIONS: Record<string, string> = {
  assigned: "assigned you an issue",
  mentioned: "mentioned you",
  replied: "replied to your comment",
  commented: "commented on an issue you follow",
  status_changed: "changed an issue status",
  page_commented: "commented on a page",
};
const bellDateFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function bellTime(value: unknown): string {
  if (typeof value === "string") {
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? bellDateFormatter.format(timestamp) : "";
  }
  if (value instanceof Date) return bellDateFormatter.format(value.getTime());
  return "";
}

/** Top-bar bell: unread count, recent items, mark-read and a link to the full inbox. */
function NotificationBell({ data }: { data: NotificationBellData }) {
  const router = useRouter();

  async function markRead(id: string) {
    if (!data.workspaceId) return;
    const result = await markNotificationReadAction({ workspaceId: data.workspaceId, id });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    router.refresh();
  }

  async function markAllRead() {
    if (!data.workspaceId) return;
    const result = await markAllNotificationsReadAction({ workspaceId: data.workspaceId });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={data.unreadCount > 0 ? `Notifications, ${data.unreadCount} unread` : "Notifications"}
          className="relative flex size-[30px] shrink-0 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
        >
          <Bell className="size-4" aria-hidden="true" />
          {data.unreadCount > 0 ? (
            <span
              className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-destructive-foreground ring-1 ring-card"
              aria-hidden="true"
            >
              {data.unreadCount > 9 ? "9+" : data.unreadCount}
            </span>
          ) : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-1rem)] p-0">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <span className="text-sm font-semibold">
            Notifications
            {data.unreadCount > 0 ? (
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">{data.unreadCount} unread</span>
            ) : null}
          </span>
          {data.unreadCount > 0 && data.workspaceId ? (
            <Button variant="link" size="sm" onClick={() => void markAllRead()}>
              <Check className="size-4" aria-hidden="true" />
              Mark all read
            </Button>
          ) : null}
        </div>
        <DropdownMenuSeparator />
        <div className="max-h-80 overflow-y-auto">
          {data.items.length === 0 ? (
            <p className="px-3 py-4 text-xs text-muted-foreground">You&apos;re all caught up</p>
          ) : (
            data.items.slice(0, 5).map((item) => (
              <DropdownMenuItem
                key={item.id}
                className="h-auto items-start gap-2 py-2"
                onSelect={() => {
                  if (!item.read && data.workspaceId) void markRead(item.id);
                  router.push(item.targetHref);
                }}
              >
                <UserAvatar id={item.actor.id} name={item.actor.name} className="mt-0.5 size-6" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">
                    <span className="font-medium">{item.actor.name}</span> {BELL_ACTIONS[item.type] ?? "sent you a notification about"}{" "}
                    {item.issueKey || item.pageTitle}
                  </span>
                  {item.excerpt ? <span className="block truncate text-xs text-muted-foreground">{item.excerpt}</span> : null}
                  <span className="block text-xs text-muted-foreground">{bellTime(item.createdAt)}</span>
                </span>
                {!item.read ? <span role="img" aria-label="Unread" className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" /> : null}
              </DropdownMenuItem>
            ))
          )}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={data.href}>View all</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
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
      sidebar={<Sidebar title={sidebar.title} titleKey={sidebar.titleKey} items={sidebarItems} />}
      mobileNav={<MobileNav title={sidebar.title} items={sidebarItems} />}
      topbar={
        <Topbar breadcrumb={props.breadcrumb} actions={props.notifications ? <NotificationBell data={props.notifications} /> : null} />
      }
    >
      {props.children}
    </AppShell>
  );
}
