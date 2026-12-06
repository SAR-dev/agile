"use client";

import { AlertTriangle, Archive, type LucideIcon, Trash2, UserCog } from "lucide-react";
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

type DangerAction = {
  id: string;
  title: string;
  description: string;
  confirmTitle: string;
  confirmDescription: string;
  buttonLabel: string;
  icon: LucideIcon;
};

const ACTIONS: readonly DangerAction[] = [
  {
    id: "transfer",
    title: "Transfer ownership",
    description: "Hand the workspace to another owner. You keep member access.",
    confirmTitle: "Transfer workspace ownership?",
    confirmDescription: "The new owner can manage members, billing, and settings immediately.",
    buttonLabel: "Transfer",
    icon: UserCog,
  },
  {
    id: "archive",
    title: "Archive workspace",
    description: "Issues and wiki pages become read-only until the workspace is restored.",
    confirmTitle: "Archive this workspace?",
    confirmDescription: "Everything stays in place, but nobody can edit it until you restore it.",
    buttonLabel: "Archive",
    icon: Archive,
  },
  {
    id: "delete",
    title: "Delete workspace",
    description: "Permanently remove all issues, pages, and uploads. This cannot be undone.",
    confirmTitle: "Delete this workspace permanently?",
    confirmDescription: "All issues, wiki pages, and attachments will be erased. This action cannot be undone.",
    buttonLabel: "Delete",
    icon: Trash2,
  },
];

/** Destructive workspace actions, each guarded by an AlertDialog confirmation. */
export function DangerZone({ onConfirm }: { onConfirm?: (id: string) => void }) {
  return (
    <div data-slot="danger-zone" className="rounded-lg border border-destructive/40 bg-card p-4">
      <div className="mb-1 flex items-center gap-2">
        <AlertTriangle className="size-4 text-destructive" />
        <h3 className="text-base font-semibold">Danger zone</h3>
      </div>
      <p className="mb-2 text-xs text-muted-foreground">
        These actions affect the whole workspace. Please read the confirmation carefully.
      </p>
      <ul>
        {ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <li key={action.id} className="flex items-center justify-between gap-4 border-b border-border/70 py-3 last:border-0">
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="flex items-center gap-2 font-medium">
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  {action.title}
                </span>
                <span className="text-xs text-muted-foreground">{action.description}</span>
              </span>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="destructive" size="sm">
                    {action.buttonLabel}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{action.confirmTitle}</AlertDialogTitle>
                    <AlertDialogDescription>{action.confirmDescription}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      onClick={() => {
                        onConfirm?.(action.id);
                        toast.success(`${action.title} confirmed (demo)`);
                      }}
                    >
                      {action.buttonLabel}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
