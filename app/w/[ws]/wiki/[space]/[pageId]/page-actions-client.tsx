"use client";

import { Archive, History, Link2, MessageSquare, MoreHorizontal, Pencil, RotateCcw, Star } from "lucide-react";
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
import { cn } from "@/lib/utils";

type PageActionsClientProps = {
  workspaceSlug: string;
  spaceKey: string;
  pageId: string;
  archived: boolean;
  canEdit: boolean;
  spaces: { key: string; name: string }[];
  parents: { id: string; title: string }[];
};

export function PageActionsClient({ workspaceSlug, spaceKey, pageId, archived, canEdit, spaces, parents }: PageActionsClientProps) {
  const [starred, setStarred] = React.useState(false);
  const [moveOpen, setMoveOpen] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [targetSpace, setTargetSpace] = React.useState(spaceKey);
  const [targetParent, setTargetParent] = React.useState("none");
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;

  return (
    <>
      {canEdit && !archived ? (
        <Button asChild>
          <Link href={`${base}/${pageId}/edit`}>
            <Pencil className="size-4" /> Edit
          </Link>
        </Button>
      ) : null}
      <Button variant="secondary" onClick={() => toast.info("Select text in the page to add an inline comment")}>
        <MessageSquare className="size-4" /> Comment
      </Button>
      <Button
        variant="secondary"
        size="icon"
        aria-label={starred ? "Unstar page" : "Star page"}
        aria-pressed={starred}
        onClick={() => {
          setStarred((current) => !current);
          toast.success(starred ? "Removed from starred" : "Page starred");
        }}
      >
        <Star className={cn("size-4", starred && "fill-current text-primary")} />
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
            <DialogDescription>Choose a space and an optional parent page.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium">Space</span>
              <Select value={targetSpace} onValueChange={setTargetSpace}>
                <SelectTrigger aria-label="Target space">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {spaces.map((space) => (
                    <SelectItem key={space.key} value={space.key}>
                      {space.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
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
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setMoveOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setMoveOpen(false);
                toast.success(`Page moved to ${targetSpace}${targetParent === "none" ? "" : " as a subpage"}`);
              }}
            >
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
              onClick={() => toast.success(archived ? "Page restored" : "Page archived")}
            >
              {archived ? "Restore" : "Archive"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
