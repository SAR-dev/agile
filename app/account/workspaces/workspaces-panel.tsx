"use client";

import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { leaveWorkspaceAction } from "@/app/actions/workspaces";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Lozenge } from "@/components/ui/lozenge";
import { Pagination, usePagination } from "@/components/ui/pagination";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type AccountWorkspace = {
  id: string;
  slug: string;
  name: string;
  initials: string;
  role: "owner" | "member";
  /** The only owner: leaving would orphan the workspace. */
  lastOwner: boolean;
};

const PAGE_SIZE = 10;

/**
 * Workspaces the person belongs to. Opening a workspace is the main action; leaving is a rare, destructive one,
 * so it sits in the row menu behind a confirmation instead of being a button on every row.
 */
function WorkspacesPanel({ workspaces, canLeave }: { workspaces: readonly AccountWorkspace[]; canLeave: boolean }) {
  const t = useTranslations("account");
  const e = useTranslations("enums");
  const [joined, setJoined] = React.useState<readonly AccountWorkspace[]>(workspaces);
  const [query, setQuery] = React.useState("");
  const [leaving, setLeaving] = React.useState<AccountWorkspace | null>(null);
  const [leavingBusy, setLeavingBusy] = React.useState(false);

  const visible = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? joined.filter((item) => `${item.name} ${item.slug}`.toLowerCase().includes(needle)) : joined;
  }, [joined, query]);
  const paging = usePagination(visible, PAGE_SIZE);

  const confirmLeave = async () => {
    if (!leaving || leavingBusy) return;
    const target = leaving;
    setLeavingBusy(true);
    try {
      const result = await leaveWorkspaceAction({ slug: target.slug });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setLeaving(null);
      setJoined((list) => list.filter((item) => item.id !== target.id));
      toast.success(t("leftWorkspace", { workspace: target.name }));
    } finally {
      setLeavingBusy(false);
    }
  };

  if (joined.length === 0) {
    return <EmptyState title={t("noWorkspaces")} />;
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{t("openOrLeave")}</p>
        {joined.length > PAGE_SIZE ? (
          <Input
            className="max-w-64"
            placeholder={t("searchWorkspaces")}
            aria-label={t("searchWorkspaces")}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              paging.setPage(0);
            }}
          />
        ) : null}
      </div>

      {visible.length === 0 ? (
        <EmptyState title={t("noMatchingWorkspaces")} />
      ) : (
        <div className="rounded-lg border border-border bg-card">
          <Table containerClassName="max-h-[640px] overflow-y-auto">
            <TableHeader sticky>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t("columnWorkspace")}</TableHead>
                <TableHead>{t("columnRole")}</TableHead>
                <TableHead>
                  <span className="sr-only">{t("actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paging.pageItems.map((workspace) => (
                <TableRow key={workspace.id}>
                  <TableCell>
                    <span className="flex items-center gap-2 py-1">
                      <span
                        aria-hidden="true"
                        className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary-subtle text-[11px] font-semibold text-primary-strong"
                      >
                        {workspace.initials}
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate font-medium">{workspace.name}</span>
                        <span className="truncate font-mono text-xs text-muted-foreground">{workspace.slug}</span>
                      </span>
                    </span>
                  </TableCell>
                  <TableCell>
                    <Lozenge>{workspace.role === "owner" ? e("workspaceRole.owner") : e("workspaceRole.member")}</Lozenge>
                  </TableCell>
                  <TableCell>
                    <span className="flex items-center justify-end gap-1">
                      <Button asChild variant="secondary" size="sm">
                        <Link href={`/w/${workspace.slug}`}>{t("open")}</Link>
                      </Button>
                      {canLeave ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t("moreActions", { workspace: workspace.name })}
                            >
                              <MoreHorizontal className="size-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem variant="destructive" disabled={workspace.lastOwner} onSelect={() => setLeaving(workspace)}>
                              {workspace.lastOwner ? t("leaveLastOwner") : t("leaveWorkspace")}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pagination {...paging} label={t("paginationLabel")} onPageChange={paging.setPage} />
        </div>
      )}

      <AlertDialog
        open={leaving !== null}
        onOpenChange={(open) => {
          if (!open && leavingBusy) return;
          if (!open) setLeaving(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("leaveTitle", { workspace: leaving?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("leaveDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={leavingBusy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={leavingBusy}
              aria-busy={leavingBusy || undefined}
              onClick={(event) => {
                // Stay open until the action settles; confirmLeave closes on success.
                event.preventDefault();
                void confirmLeave();
              }}
            >
              {t("leaveWorkspace")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

export { WorkspacesPanel };
