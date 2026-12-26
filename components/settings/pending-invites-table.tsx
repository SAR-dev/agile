"use client";

import { RotateCw, X } from "lucide-react";
import { useTranslations } from "next-intl";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type PendingInvite = {
  id: string;
  email: string;
  role: "owner" | "member";
  /** Already formatted for display, e.g. "2 hours ago". */
  invitedAt: string;
  /** Expired invites can only be revoked or replaced. */
  expired?: boolean;
};

const SAMPLE_INVITES: readonly PendingInvite[] = [
  { id: "i-1", email: "sam@acme.dev", role: "member", invitedAt: "2 hours ago" },
  { id: "i-2", email: "lee@acme.dev", role: "member", invitedAt: "Yesterday" },
  { id: "i-3", email: "noor@acme.dev", role: "owner", invitedAt: "3 days ago" },
];

/** Outstanding workspace invitations with resend and revoke actions. */
export function PendingInvitesTable({
  invites = SAMPLE_INVITES,
  onResend,
  onRevoke,
}: {
  invites?: readonly PendingInvite[];
  /** Return false when the resend failed (the error is already reported). */
  onResend?: (id: string) => unknown;
  /** Return false when the revoke failed; the row then stays. */
  onRevoke?: (id: string) => unknown;
}) {
  const t = useTranslations("workspace");
  const e = useTranslations("enums");
  const [rows, setRows] = React.useState<readonly PendingInvite[]>(invites);
  const [resentId, setResentId] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const [revokingInvite, setRevokingInvite] = React.useState<PendingInvite | null>(null);

  const resend = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      const outcome = await onResend?.(id);
      if (outcome === false) return;
      setResentId(id);
      toast.success(t("invitationResent"));
    } finally {
      setBusyId(null);
    }
  };

  const revoke = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      const outcome = await onRevoke?.(id);
      if (outcome === false) return;
      setRevokingInvite(null);
      setRows((current) => current.filter((row) => row.id !== id));
      if (resentId === id) setResentId(null);
      toast.success(t("invitationRevoked"));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div data-slot="pending-invites-table" className="rounded-lg border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>{t("columnEmail")}</TableHead>
            <TableHead>{t("columnRole")}</TableHead>
            <TableHead>{t("columnInvited")}</TableHead>
            <TableHead>
              <span className="sr-only">{t("actions")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((invite) => (
            <TableRow key={invite.id}>
              <TableCell className="font-medium">{invite.email}</TableCell>
              <TableCell className="text-muted-foreground">{e(`workspaceRole.${invite.role}`)}</TableCell>
              <TableCell className="text-xs whitespace-normal text-muted-foreground">
                {resentId === invite.id ? t("resentJustNow") : invite.invitedAt}
              </TableCell>
              <TableCell>
                <span className="flex items-center justify-end gap-1">
                  {invite.expired ? null : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="max-sm:size-7 max-sm:px-0"
                      aria-label={t("resendInvitationTo", { email: invite.email })}
                      disabled={busyId === invite.id}
                      onClick={() => void resend(invite.id)}
                    >
                      <RotateCw className="size-4" />
                      <span className="max-sm:sr-only">{t("resend")}</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    aria-label={t("revokeInvitationFor", { email: invite.email })}
                    disabled={busyId === invite.id}
                    onClick={() => setRevokingInvite(invite)}
                  >
                    <X className="size-4" />
                  </Button>
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <AlertDialog
        open={revokingInvite !== null}
        onOpenChange={(open) => {
          if (!open && busyId) return;
          if (!open) setRevokingInvite(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("revokeInviteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("revokeInviteBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyId !== null}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busyId !== null}
              aria-busy={busyId !== null || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (revokingInvite) void revoke(revokingInvite.id);
              }}
            >
              {t("revokeInvitationFor", { email: revokingInvite?.email ?? "" })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
