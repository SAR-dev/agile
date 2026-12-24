"use client";

import { useTranslations } from "next-intl";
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
import { TicketChip } from "./ticket-chip";

export type BlockedTransitionBlocker = {
  projectKey: string;
  number: number;
  title: string;
  statusName: string;
  category: "todo" | "doing" | "done";
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Open blockers the viewer may see; may be empty when every blocker is in a project they cannot view. */
  blockers: readonly BlockedTransitionBlocker[];
  /** False shows the refused variant (no override button) for non-leads. */
  canOverride: boolean;
  busy?: boolean;
  onConfirm: () => void;
};

/**
 * Shown when a move to a Done-category status is refused for open blockers
 * (enforced blocking). Leads may hand-confirm the move anyway; the override
 * is re-checked and recorded server-side.
 */
export function BlockedTransitionDialog({ open, onOpenChange, blockers, canOverride, busy, onConfirm }: Props) {
  const t = useTranslations("tickets");
  const tc = useTranslations("common");
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-slot="blocked-transition-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("blockedTransitionTitle")}</AlertDialogTitle>
          <AlertDialogDescription>{canOverride ? t("blockedTransitionBody") : t("blockedRefusedBody")}</AlertDialogDescription>
        </AlertDialogHeader>
        {blockers.length > 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("blockedByHeading")}</p>
            {blockers.map((blocker) => (
              <TicketChip
                key={`${blocker.projectKey}-${blocker.number}`}
                projectKey={blocker.projectKey}
                number={blocker.number}
                title={blocker.title}
                category={blocker.category}
                statusName={blocker.statusName}
              />
            ))}
          </div>
        ) : null}
        <AlertDialogFooter>
          {/* The repo's AlertDialogCancel is a plain button (not the Radix
              primitive), so closing is wired explicitly here. */}
          <AlertDialogCancel disabled={busy} onClick={() => onOpenChange(false)}>
            {canOverride ? tc("cancel") : tc("close")}
          </AlertDialogCancel>
          {canOverride ? (
            <AlertDialogAction
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={(event) => {
                // Keep the dialog open while the confirmed move is in flight;
                // the parent closes it once the write settles.
                event.preventDefault();
                onConfirm();
              }}
            >
              {t("overrideTransition")}
            </AlertDialogAction>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
