"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { inviteMembersAction, resendInviteAction, revokeInviteAction } from "@/app/actions/invites";
import { InviteDialog } from "@/components/settings/invite-dialog";
import { type PendingInvite, PendingInvitesTable } from "@/components/settings/pending-invites-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Lozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type HistoryInvite = {
  id: string;
  email: string;
  role: "owner" | "member";
  state: "accepted" | "revoked" | "expired";
  invitedBy: string;
  sentAt: string;
};

const STATE_TONE: Record<HistoryInvite["state"], "done" | "neutral" | "danger"> = {
  accepted: "done",
  revoked: "danger",
  expired: "neutral",
};

/** Pending and historical invitations; send/resend/revoke go through server actions, rows update locally on success. */
export function InvitesClient({
  pending,
  history,
  dailyUsed,
  dailyLimit,
  readOnly,
  slug,
}: {
  pending: readonly PendingInvite[];
  history: readonly HistoryInvite[];
  dailyUsed: number;
  dailyLimit: number;
  readOnly: boolean;
  slug: string;
}) {
  const t = useTranslations("workspace");
  const e = useTranslations("enums");
  const [rows, setRows] = React.useState<readonly PendingInvite[]>(pending);

  // The dialog owns the success toast; this only mirrors rows on success
  // and reports the error result back to it.
  const sendInvites = async (emails: string[], role: "owner" | "member") => {
    const result = await inviteMembersAction({ slug, emails, role });
    if (result.ok) {
      setRows((current) => [
        ...result.data.map((invite) => ({
          id: invite.id,
          email: invite.email,
          role: invite.role,
          invitedAt: t("justNow"),
        })),
        ...current,
      ]);
      const failed = result.data.filter((invite) => !invite.emailed).map((invite) => invite.email);
      if (failed.length > 0) {
        return { ok: false as const, error: { code: "email", message: t("inviteEmailFailed", { emails: failed.join(", ") }) } };
      }
    }
    return result;
  };

  const resend = async (id: string): Promise<boolean> => {
    const result = await resendInviteAction({ id });
    if (!result.ok) {
      toast.error(result.error.message);
      return false;
    }
    if (!result.data.emailed) {
      toast.error(t("inviteEmailFailed", { emails: result.data.email }));
      return false;
    }
    return true;
  };

  const revoke = async (id: string): Promise<boolean> => {
    const result = await revokeInviteAction({ id });
    if (!result.ok) {
      toast.error(result.error.message);
      return false;
    }
    setRows((current) => current.filter((row) => row.id !== id));
    return true;
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {t("dailyCap", { used: dailyUsed, limit: dailyLimit, left: dailyLimit - dailyUsed })}
        </p>
        {!readOnly ? <InviteDialog onInvite={sendInvites} /> : null}
      </div>

      <Tabs defaultValue="pending">
        <TabsList>
          <TabsTrigger value="pending">{t("tabPending")}</TabsTrigger>
          <TabsTrigger value="history">{t("tabHistory")}</TabsTrigger>
        </TabsList>
        <TabsContent value="pending" className="pt-3">
          {rows.length === 0 ? (
            <EmptyState
              title={t("noPendingInvitations")}
              action={!readOnly ? <span className="text-xs text-muted-foreground">{t("inviteHint")}</span> : undefined}
            />
          ) : (
            <PendingInvitesTable key={rows.length} invites={rows} onResend={resend} onRevoke={revoke} />
          )}
        </TabsContent>
        <TabsContent value="history" className="pt-3">
          <div className="rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{t("columnEmail")}</TableHead>
                  <TableHead>{t("columnState")}</TableHead>
                  <TableHead>{t("columnRole")}</TableHead>
                  <TableHead>{t("columnInvitedBy")}</TableHead>
                  <TableHead>{t("columnSent")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map((invite) => (
                  <TableRow key={invite.id}>
                    <TableCell className="font-medium">{invite.email}</TableCell>
                    <TableCell>
                      <Lozenge tone={STATE_TONE[invite.state]}>{e(`inviteState.${invite.state}`)}</Lozenge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{e(`workspaceRole.${invite.role}`)}</TableCell>
                    <TableCell className="text-muted-foreground">{invite.invitedBy}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{invite.sentAt}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      <p className="text-xs text-muted-foreground">{t("invitesExpire")}</p>
    </div>
  );
}
