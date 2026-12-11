"use client";

import { RotateCw, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type PendingInvite = {
  id: string;
  email: string;
  role: "owner" | "member";
  /** Already formatted for display, e.g. "2 hours ago". */
  invitedAt: string;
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
  onResend?: (id: string) => void;
  onRevoke?: (id: string) => void;
}) {
  const t = useTranslations("workspace");
  const e = useTranslations("enums");
  const [rows, setRows] = React.useState<readonly PendingInvite[]>(invites);
  const [resentId, setResentId] = React.useState<string | null>(null);

  const resend = (id: string) => {
    setResentId(id);
    onResend?.(id);
    toast.success(t("invitationResent"));
  };

  const revoke = (id: string) => {
    setRows((current) => current.filter((row) => row.id !== id));
    if (resentId === id) setResentId(null);
    onRevoke?.(id);
    toast.success(t("invitationRevoked"));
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
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="max-sm:size-7 max-sm:px-0"
                    aria-label={t("resendInvitationTo", { email: invite.email })}
                    onClick={() => resend(invite.id)}
                  >
                    <RotateCw className="size-4" />
                    <span className="max-sm:sr-only">{t("resend")}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    aria-label={t("revokeInvitationFor", { email: invite.email })}
                    onClick={() => revoke(invite.id)}
                  >
                    <X className="size-4" />
                  </Button>
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
