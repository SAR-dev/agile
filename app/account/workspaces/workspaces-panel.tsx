"use client";

import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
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
  const [joined, setJoined] = React.useState<readonly AccountWorkspace[]>(workspaces);
  const [query, setQuery] = React.useState("");
  const [leaving, setLeaving] = React.useState<AccountWorkspace | null>(null);

  const visible = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? joined.filter((item) => `${item.name} ${item.slug}`.toLowerCase().includes(needle)) : joined;
  }, [joined, query]);
  const paging = usePagination(visible, PAGE_SIZE);

  const confirmLeave = () => {
    if (!leaving) return;
    const target = leaving;
    setJoined((list) => list.filter((item) => item.id !== target.id));
    setLeaving(null);
    toast.success(`You left ${target.name}`);
  };

  if (joined.length === 0) {
    return <EmptyState title="You are not a member of any workspace. Ask an owner for an invite." />;
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Open a workspace, or leave one you no longer work in.</p>
        {joined.length > PAGE_SIZE ? (
          <Input
            className="max-w-64"
            placeholder="Search workspaces"
            aria-label="Search workspaces"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              paging.setPage(0);
            }}
          />
        ) : null}
      </div>

      {visible.length === 0 ? (
        <EmptyState title="No workspaces match this search." />
      ) : (
        <div className="rounded-lg border border-border bg-card">
          <Table containerClassName="max-h-[640px] overflow-y-auto">
            <TableHeader sticky>
              <TableRow className="hover:bg-transparent">
                <TableHead>WORKSPACE</TableHead>
                <TableHead>ROLE</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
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
                    <Lozenge>{workspace.role === "owner" ? "Owner" : "Member"}</Lozenge>
                  </TableCell>
                  <TableCell>
                    <span className="flex items-center justify-end gap-1">
                      <Button asChild variant="secondary" size="sm">
                        <Link href={`/w/${workspace.slug}`}>Open</Link>
                      </Button>
                      {canLeave ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button type="button" variant="ghost" size="icon-sm" aria-label={`More actions for ${workspace.name}`}>
                              <MoreHorizontal className="size-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem variant="destructive" disabled={workspace.lastOwner} onSelect={() => setLeaving(workspace)}>
                              {workspace.lastOwner ? "Leave (last owner)" : "Leave workspace"}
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
          <Pagination {...paging} label="workspaces" onPageChange={paging.setPage} />
        </div>
      )}

      <AlertDialog open={leaving !== null} onOpenChange={(open) => (open ? undefined : setLeaving(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave {leaving?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              You lose access to its projects and wiki. An owner has to invite you again if you want to come back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={confirmLeave}>
              Leave workspace
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

export { WorkspacesPanel };
