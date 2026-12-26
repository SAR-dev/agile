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
import { Tooltip } from "@/components/ui/tooltip";
import { WorkspaceIcon } from "@/components/workspaces/workspace-icon";

type Workspaces = Extract<Awaited<ReturnType<typeof myWorkspacesAction>>, { ok: true }>["data"];

/** The rail's workspace tile: opens the caller's workspaces and the full list (`/w`). */
export function WorkspaceSwitcher({
  workspaceId,
  initials,
  iconKey,
  name,
  href,
  tooltip = false,
}: {
  tooltip?: boolean;
  workspaceId?: string;
  initials: string;
  iconKey?: string | null;
  name: string;
  /** Home of the current workspace; marks its entry in the menu. */
  href: string;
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
      <Tooltip label={name} side="right" enabled={tooltip}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t("workspaceMenuNamed", { name })}
            title={tooltip ? undefined : name}
            className="mb-2.5 flex shrink-0 items-center gap-2 rounded-lg focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none rail-wide:h-9 rail-wide:w-full rail-wide:border rail-wide:border-border rail-wide:bg-card rail-wide:px-2 rail-wide:hover:bg-accent rail-wide:[&>*:first-child]:size-5 rail-wide:[&>*:first-child]:text-[9px]"
          >
            <WorkspaceIcon workspaceId={workspaceId} initials={initials} iconKey={iconKey} />
            <span className="hidden min-w-0 flex-1 truncate text-left text-sm font-semibold rail-wide:block">{name}</span>
            <ChevronsUpDown aria-hidden="true" className="hidden size-3.5 shrink-0 text-muted-foreground rail-wide:block" />
          </button>
        </DropdownMenuTrigger>
      </Tooltip>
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
