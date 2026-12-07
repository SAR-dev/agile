"use client";

import { Archive, History, Link2, MessageSquare, MoreHorizontal, Pencil, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { archivePageAction, movePageAction, restorePageAction } from "@/app/actions/wiki";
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
import { CopyButton } from "@/components/ui/copy-button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type PageActionsClientProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  spaceName: string;
  pageId: string;
  archived: boolean;
  canEdit: boolean;
  parents: { id: string; title: string }[];
};

export function PageActionsClient({
  workspaceSlug,
  workspaceId,
  spaceKey,
  spaceName,
  pageId,
  archived,
  canEdit,
  parents,
}: PageActionsClientProps) {
  const router = useRouter();
  const [moveOpen, setMoveOpen] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [targetParent, setTargetParent] = React.useState("none");
  const [moving, setMoving] = React.useState(false);
  const [archiving, setArchiving] = React.useState(false);
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;

  const movePage = async () => {
    setMoving(true);
    const result = await movePageAction({
      workspaceId,
      spaceKey,
      pageId,
      parentId: targetParent === "none" ? null : targetParent,
      beforeId: null,
    });
    setMoving(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? "Something went wrong");
      return;
    }
    setMoveOpen(false);
    toast.success("Page moved");
    router.refresh();
  };

  const archiveOrRestore = async () => {
    setArchiving(true);
    const result = archived
      ? await restorePageAction({ workspaceId, spaceKey, pageId })
      : await archivePageAction({ workspaceId, spaceKey, pageId });
    setArchiving(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? "Something went wrong");
      return;
    }
    toast.success(archived ? "Page restored" : "Page archived");
    router.refresh();
  };

  return (
    <>
      {canEdit && !archived ? (
        <Button asChild>
          <Link href={`${base}/${pageId}/edit`}>
            <Pencil className="size-4" /> Edit
          </Link>
        </Button>
      ) : null}
      <Button
        variant="secondary"
        onClick={() => document.getElementById("comments")?.scrollIntoView({ behavior: "smooth", block: "start" })}
      >
        <MessageSquare className="size-4" /> Comment
      </Button>
      <CopyButton value={`${base}/${pageId}`} label="Copy page link" iconOnly />
      <Button asChild variant="secondary">
        <Link href={`${base}/${pageId}/history`}>
          <History className="size-4" /> History
        </Link>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary" size="icon" aria-label="More page actions">
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canEdit ? (
            <DropdownMenuItem onSelect={() => setMoveOpen(true)}>
              <Link2 className="size-4" /> Move page…
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          {canEdit ? (
            <DropdownMenuItem variant="destructive" onSelect={() => setArchiveOpen(true)}>
              {archived ? <RotateCcw className="size-4" /> : <Archive className="size-4" />}
              {archived ? "Restore page" : "Archive page"}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move page</DialogTitle>
            <DialogDescription>Choose a parent page within {spaceName}.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">Parent</span>
            <Select value={targetParent} onValueChange={setTargetParent}>
              <SelectTrigger aria-label="Target parent page">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No parent (top level)</SelectItem>
                {parents.map((parent) => (
                  <SelectItem key={parent.id} value={parent.id}>
                    {parent.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setMoveOpen(false)}>
              Cancel
            </Button>
            <Button disabled={moving} onClick={() => void movePage()}>
              Move page
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{archived ? "Restore this page?" : "Archive this page?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {archived
                ? "The page will return to the space tree and search results."
                : "The page leaves the tree but stays in history and can be restored."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={archiving}
              onClick={() => void archiveOrRestore()}
            >
              {archived ? "Restore" : "Archive"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
