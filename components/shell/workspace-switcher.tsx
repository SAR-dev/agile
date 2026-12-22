"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { myWorkspacesAction } from "@/app/actions/project-nav";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WorkspaceIcon } from "@/components/workspaces/workspace-icon";
import { cn } from "@/lib/utils";

/** Trigger layout for each place the menu sits: the rail, the admin sidebar, or the phone menu panel. */
const TRIGGER = {
  rail: "mb-2.5 md:h-9 md:w-full md:border md:border-border md:bg-card md:px-2 md:hover:bg-accent md:[&>*:first-child]:size-5 md:[&>*:first-child]:text-[9px]",
  sidebar:
    "mb-2.5 h-9 w-full border border-border bg-card px-2 hover:bg-accent max-xl:size-8 max-xl:justify-center max-xl:px-0 [&>*:first-child]:size-5 [&>*:first-child]:text-[9px]",
  panel: "h-10 w-full border border-border bg-card px-2.5 hover:bg-accent [&>*:first-child]:size-5",
};
const DETAIL = { rail: "hidden md:block", sidebar: "max-xl:hidden", panel: "" };

type Workspaces = Extract<Awaited<ReturnType<typeof myWorkspacesAction>>, { ok: true }>["data"];

/** The rail's workspace tile: opens the caller's workspaces and the full list (`/w`). */
export function WorkspaceSwitcher({
  workspaceId,
  initials,
  iconKey,
  name,
  href,
  icon,
  variant = "rail",
}: {
  workspaceId?: string;
  initials: string;
  iconKey?: string | null;
  name: string;
  /** Home of the current workspace; marks its entry in the menu. */
  href: string;
  /** Drawn instead of the workspace tile (admin, which is not a workspace). */
  icon?: React.ReactNode;
  variant?: keyof typeof TRIGGER;
}) {
  const t = useTranslations("nav");
  const common = useTranslations("common");
  const [workspaces, setWorkspaces] = React.useState<Workspaces | null>(null);
  const [loading, setLoading] = React.useState(false);

  // Reloaded on each open so a renamed or newly joined workspace shows up. A failed load
  // keeps the last list; "All workspaces" always works.
  const load = (open: boolean) => {
    if (!open) return;
    setLoading(true);
    void myWorkspacesAction()
      .then((result) => {
        if (result.ok) setWorkspaces(result.data);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  return (
    <DropdownMenu onOpenChange={load}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t("workspaceMenuNamed", { name })}
          title={name}
          className={cn(
            "flex shrink-0 items-center gap-2 rounded-lg focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none",
            TRIGGER[variant],
          )}
        >
          {icon ?? <WorkspaceIcon workspaceId={workspaceId} initials={initials} iconKey={iconKey} />}
          <span className={cn("min-w-0 flex-1 truncate text-left text-sm font-semibold", DETAIL[variant])}>{name}</span>
          <ChevronsUpDown aria-hidden="true" className={cn("size-3.5 shrink-0 text-muted-foreground", DETAIL[variant])} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-56 overflow-y-auto">
        <DropdownMenuLabel>{t("yourWorkspaces")}</DropdownMenuLabel>
        {workspaces?.map((workspace) => {
          const current = `/w/${workspace.slug}` === href;
          return (
            <DropdownMenuItem key={workspace.id} asChild>
              <Link href={`/w/${workspace.slug}`} aria-current={current ? "true" : undefined}>
                <WorkspaceIcon
                  workspaceId={workspace.id}
                  initials={workspace.name.slice(0, 2).toUpperCase()}
                  iconKey={workspace.iconKey}
                  className="size-5 text-[9px]"
                />
                <span className="min-w-0 flex-1 truncate">{workspace.name}</span>
                {current ? <Check aria-hidden="true" className="size-4" /> : null}
              </Link>
            </DropdownMenuItem>
          );
        })}
        {!workspaces && loading ? <DropdownMenuItem disabled>{common("loading")}</DropdownMenuItem> : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/w">{t("allWorkspaces")}</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
