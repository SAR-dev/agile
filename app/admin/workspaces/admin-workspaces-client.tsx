"use client";

import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { adminSetWorkspaceArchivedAction, adminSetWorkspaceQuotaAction } from "@/app/actions/admin";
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBytes } from "@/lib/format/bytes";
import { useAdminAction } from "../use-admin-action";

type Row = {
  id: string;
  slug: string;
  name: string;
  archived: boolean;
  quotaBytes: number | null;
  members: number;
  projects: number;
  issues: number;
  storageBytes: number;
};

const MB = 1048576;

export function AdminWorkspacesClient({ workspaces }: { workspaces: Row[] }) {
  const [archiving, setArchiving] = useState<Row | null>(null);
  const [editingQuota, setEditingQuota] = useState<Row | null>(null);
  const [quotaMb, setQuotaMb] = useState("");
  const { run, pending } = useAdminAction();

  function openQuota(workspace: Row) {
    setQuotaMb(workspace.quotaBytes ? String(Math.round(workspace.quotaBytes / MB)) : "");
    setEditingQuota(workspace);
  }

  const quotaValue = Number(quotaMb);
  const quotaInvalid = quotaMb.trim() !== "" && (!Number.isFinite(quotaValue) || quotaValue < 1);

  if (workspaces.length === 0) {
    return <EmptyState title="No workspaces yet. Create one with cli.js on the server." />;
  }

  return (
    <>
      <div className="rounded-lg border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-3">Workspace</TableHead>
              <TableHead className="text-right max-md:hidden">Members</TableHead>
              <TableHead className="text-right max-lg:hidden">Projects</TableHead>
              <TableHead className="text-right max-lg:hidden">Issues</TableHead>
              <TableHead className="min-w-40 max-sm:hidden">Attachments</TableHead>
              <TableHead className="pr-3 text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {workspaces.map((workspace) => (
              <TableRow key={workspace.id} data-workspace-slug={workspace.slug} className="h-12">
                <TableCell className="max-w-0 min-w-40 pl-3">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{workspace.name}</span>
                    {workspace.archived ? <Lozenge tone="danger">Archived</Lozenge> : null}
                  </div>
                  <Link
                    href={`/w/${workspace.slug}`}
                    className="font-mono text-xs text-muted-foreground hover:text-foreground hover:underline"
                  >
                    {workspace.slug}
                  </Link>
                </TableCell>
                <TableCell className="text-right text-muted-foreground tabular-nums max-md:hidden">{workspace.members}</TableCell>
                <TableCell className="text-right text-muted-foreground tabular-nums max-lg:hidden">{workspace.projects}</TableCell>
                <TableCell className="text-right text-muted-foreground tabular-nums max-lg:hidden">{workspace.issues}</TableCell>
                <TableCell className="max-sm:hidden">
                  <div className="flex flex-col gap-1">
                    <span className="text-xs text-muted-foreground">
                      {formatBytes(workspace.storageBytes)}
                      {workspace.quotaBytes ? ` of ${formatBytes(workspace.quotaBytes)}` : " · no limit"}
                    </span>
                    {workspace.quotaBytes ? (
                      <Progress
                        value={workspace.storageBytes}
                        max={workspace.quotaBytes}
                        aria-label={`Attachment storage used by ${workspace.name}`}
                        indicatorClassName={workspace.storageBytes >= workspace.quotaBytes ? "bg-destructive" : undefined}
                      />
                    ) : null}
                  </div>
                </TableCell>
                <TableCell className="pr-3">
                  <div className="flex items-center justify-end gap-1.5">
                    {workspace.archived ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={pending}
                        onClick={() =>
                          run(
                            () => adminSetWorkspaceArchivedAction({ slug: workspace.slug, archived: false }),
                            `${workspace.name} restored`,
                          )
                        }
                      >
                        Restore
                      </Button>
                    ) : (
                      <Button size="sm" variant="secondary" disabled={pending} onClick={() => setArchiving(workspace)}>
                        Archive
                      </Button>
                    )}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon-sm" variant="ghost" aria-label={`More actions for ${workspace.name}`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => openQuota(workspace)}>Set attachment quota</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <AlertDialog open={archiving !== null} onOpenChange={(open) => !open && setArchiving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive {archiving?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its {archiving?.members ?? 0} member{archiving?.members === 1 ? "" : "s"} lose access right away. Nothing is deleted, and you
              can restore it from this page.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                if (!archiving) return;
                const target = archiving;
                run(
                  () => adminSetWorkspaceArchivedAction({ slug: target.slug, archived: true }),
                  `${target.name} archived`,
                  () => setArchiving(null),
                );
              }}
            >
              Archive workspace
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={editingQuota !== null} onOpenChange={(open) => !open && setEditingQuota(null)}>
        <DialogContent>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!editingQuota || quotaInvalid) return;
              const target = editingQuota;
              run(
                () => adminSetWorkspaceQuotaAction({ slug: target.slug, quotaBytes: quotaValue > 0 ? Math.round(quotaValue * MB) : null }),
                quotaValue > 0 ? `Quota for ${target.name} set to ${quotaValue} MB` : `Quota removed for ${target.name}`,
                () => setEditingQuota(null),
              );
            }}
          >
            <DialogHeader>
              <DialogTitle>Attachment quota for {editingQuota?.name}</DialogTitle>
              <DialogDescription>
                {editingQuota ? `${formatBytes(editingQuota.storageBytes)} used now. ` : ""}Leave empty to remove the limit.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="quota-mb" className="text-xs font-medium">
                Quota in MB
              </Label>
              <Input
                id="quota-mb"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={quotaMb}
                onChange={(event) => setQuotaMb(event.target.value)}
                aria-invalid={quotaInvalid}
                aria-describedby={quotaInvalid ? "quota-error" : undefined}
                placeholder="No limit"
              />
              {quotaInvalid ? (
                <p id="quota-error" role="alert" className="text-xs text-destructive">
                  Enter a whole number of 1 or more, or leave it empty.
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setEditingQuota(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending || quotaInvalid}>
                Save quota
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
