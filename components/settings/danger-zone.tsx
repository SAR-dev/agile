"use client";

import { AlertTriangle, Archive, type LucideIcon, Trash2, UserCog } from "lucide-react";
import { useTranslations } from "next-intl";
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

/** Destructive workspace actions, each guarded by an AlertDialog confirmation. */
export function DangerZone({ onConfirm }: { onConfirm?: (id: string) => void }) {
  const t = useTranslations("workspace");
  const actions: readonly DangerAction[] = [
    {
      id: "transfer",
      title: t("transferTitle"),
      description: t("transferDescription"),
      confirmTitle: t("transferConfirmTitle"),
      confirmDescription: t("transferConfirmDescription"),
      buttonLabel: t("transferButton"),
      icon: UserCog,
    },
    {
      id: "archive",
      title: t("archiveTitle"),
      description: t("archiveDescription"),
      confirmTitle: t("archiveConfirmTitle"),
      confirmDescription: t("archiveConfirmDescription"),
      buttonLabel: t("archiveButton"),
      icon: Archive,
    },
    {
      id: "delete",
      title: t("deleteTitle"),
      description: t("deleteDescription"),
      confirmTitle: t("deleteConfirmTitle"),
      confirmDescription: t("deleteConfirmDescription"),
      buttonLabel: t("deleteButton"),
      icon: Trash2,
    },
  ];

  return (
    <div data-slot="danger-zone" className="rounded-lg border border-destructive/40 bg-card p-4">
      <div className="mb-1 flex items-center gap-2">
        <AlertTriangle className="size-4 text-destructive" />
        <h3 className="text-base font-semibold">{t("dangerZone")}</h3>
      </div>
      <p className="mb-2 text-xs text-muted-foreground">{t("dangerZoneDescription")}</p>
      <ul>
        {actions.map((action) => {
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
                    <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
                    <AlertDialogAction
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      onClick={() => {
                        onConfirm?.(action.id);
                        toast.success(t("confirmedDemo", { action: action.title }));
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
