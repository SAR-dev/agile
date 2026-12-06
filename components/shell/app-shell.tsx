import { Bell, FileText, Home, KanbanSquare, Search } from "lucide-react";
import type * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type RailItem = { id: string; label: string; href: string; icon: React.ReactNode; active?: boolean; dot?: boolean };

export const DEFAULT_RAIL: RailItem[] = [
  { id: "home", label: "Home", href: "#", icon: <Home /> },
  { id: "issues", label: "Issues", href: "#", icon: <KanbanSquare />, active: true },
  { id: "wiki", label: "Wiki", href: "#", icon: <FileText /> },
  { id: "notifications", label: "Notifications", href: "#", icon: <Bell />, dot: true },
];

/** 52px light rail: workspace switcher on top, areas, account at the bottom. */
export function Rail({
  workspaceInitials,
  items = DEFAULT_RAIL,
  user,
}: {
  workspaceInitials: string;
  items?: RailItem[];
  user: { id: string; name: string };
}) {
  return (
    <nav aria-label="Areas" className="flex w-[52px] shrink-0 flex-col items-center gap-1.5 border-r border-border bg-rail py-2.5">
      <button
        type="button"
        aria-label="Switch workspace"
        className="mb-2.5 flex size-8 items-center justify-center rounded-lg bg-primary text-xs font-semibold text-primary-foreground"
      >
        {workspaceInitials}
      </button>
      {items.map((item) => (
        <a
          key={item.id}
          href={item.href}
          aria-label={item.label}
          aria-current={item.active ? "page" : undefined}
          className={cn(
            "relative flex size-[34px] items-center justify-center rounded-lg text-rail-foreground transition-colors hover:bg-card/70 [&_svg]:size-4",
            item.active && "bg-card text-primary shadow-sm",
          )}
        >
          {item.icon}
          {item.dot ? <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-priority-high ring-2 ring-rail" /> : null}
        </a>
      ))}
      <div className="flex-1" />
      <UserAvatar id={user.id} name={user.name} className="size-[26px]" />
    </nav>
  );
}

export type SidebarItem = { id: string; label: string; href: string; active?: boolean };

/** 220px context sidebar. Content changes by area (issues, wiki, settings). */
export function Sidebar({
  title,
  titleKey,
  items,
  starred,
}: {
  title: string;
  titleKey?: string;
  items: SidebarItem[];
  starred?: SidebarItem[];
}) {
  const link = (item: SidebarItem) => (
    <a
      key={item.id}
      href={item.href}
      aria-current={item.active ? "page" : undefined}
      className={cn(
        "flex h-[30px] items-center rounded-md px-2.5 text-sm transition-colors hover:bg-accent",
        item.active && "bg-primary-subtle font-semibold text-primary-strong hover:bg-primary-subtle",
      )}
    >
      {item.label}
    </a>
  );
  return (
    <aside className="flex w-[220px] shrink-0 flex-col gap-0.5 border-r border-border bg-sidebar px-2.5 py-3.5">
      <div className="px-2 pb-2.5 text-base font-semibold">
        {title}
        {titleKey ? <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">{titleKey}</span> : null}
      </div>
      {items.map(link)}
      {starred?.length ? (
        <>
          <div className="px-2.5 pt-[18px] pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground">STARRED</div>
          {starred.map(link)}
        </>
      ) : null}
    </aside>
  );
}

/** 44px top bar: breadcrumb, search (opens the command palette), + Create. */
export function Topbar({ breadcrumb, onSearch }: { breadcrumb: string[]; onSearch?: () => void }) {
  const last = breadcrumb.length - 1;
  return (
    <header className="flex h-11 shrink-0 items-center gap-3 border-b border-border px-5">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm text-muted-foreground">
        {breadcrumb.map((part, i) => (
          <span key={part} className={cn("flex items-center gap-1.5", i === last && "font-semibold text-foreground")}>
            {part}
            {i < last ? <span aria-hidden="true">›</span> : null}
          </span>
        ))}
      </nav>
      <div className="flex-1" />
      <button
        type="button"
        onClick={onSearch}
        className="flex h-[30px] w-60 items-center justify-between rounded-lg border border-border bg-card px-2.5 text-sm text-muted-foreground hover:border-border-strong"
      >
        <span className="flex items-center gap-2">
          <Search className="size-4" />
          Search or jump to…
        </span>
        <kbd className="font-mono text-[11px]">⌘K</kbd>
      </button>
      <Button size="default">+ Create</Button>
    </header>
  );
}

/** Full shell: rail | sidebar | (topbar over content). Phone layouts collapse the sidebar (see pages-plan section 12). */
export function AppShell({
  rail,
  sidebar,
  topbar,
  children,
}: {
  rail: React.ReactNode;
  sidebar?: React.ReactNode;
  topbar: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen bg-background">
      {rail}
      <div className="hidden md:flex">{sidebar}</div>
      <div className="flex min-w-0 flex-1 flex-col">
        {topbar}
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
