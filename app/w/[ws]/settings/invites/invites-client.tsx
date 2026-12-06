"use client";

import { Link2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { inviteMembersAction, resendInviteAction, revokeInviteAction } from "@/app/actions/invites";
import { InviteDialog } from "@/components/settings/invite-dialog";
import { type PendingInvite, PendingInvitesTable } from "@/components/settings/pending-invites-table";
import { Button } from "@/components/ui/button";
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

/** Pending and historical invitations. Local state only; nothing is persisted in the prototype. */
export function InvitesClient({
  pending,
  history,
  dailyUsed,
  dailyLimit,
  demoLink,
  readOnly,
  slug,
}: {
  pending: readonly PendingInvite[];
  history: readonly HistoryInvite[];
  dailyUsed: number;
  dailyLimit: number;
  demoLink: string;
  readOnly: boolean;
  slug: string;
}) {
  const [rows, setRows] = React.useState<readonly PendingInvite[]>(pending);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${demoLink}`);
      toast.success("Invite link copied");
    } catch {
      toast.error("Could not copy the invite link");
    }
  };

  const sendInvites = async (emails: string[], role: "owner" | "member") => {
    const result = await inviteMembersAction({ slug, emails, role });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setRows((current) => [
      ...result.data.map((invite) => ({
        id: invite.id,
        email: invite.email,
        role: invite.role,
        invitedAt: "Just now",
      })),
      ...current,
    ]);
    toast.success(`Sent ${result.data.length} invitation${result.data.length === 1 ? "" : "s"}`);
  };

  const resend = async (id: string) => {
    const result = await resendInviteAction({ id });
    if (!result.ok) toast.error(result.error.message);
    else toast.success("Invitation resent");
  };

  const revoke = async (id: string) => {
    const result = await revokeInviteAction({ id });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setRows((current) => current.filter((row) => row.id !== id));
    toast.success("Invitation revoked");
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Daily invite cap: {dailyUsed} of {dailyLimit} used · {dailyLimit - dailyUsed} left today
        </p>
        {!readOnly ? (
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={copyLink}>
              <Link2 className="size-4" />
              Copy invite link
            </Button>
            <InviteDialog onInvite={sendInvites} />
          </div>
        ) : null}
      </div>

      <Tabs defaultValue="pending">
        <TabsList>
          <TabsTrigger value="pending">Pending</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        <TabsContent value="pending" className="pt-3">
          {rows.length === 0 ? (
            <EmptyState
              title="No pending invitations."
              action={!readOnly ? <span className="text-xs text-muted-foreground">Use “Invite people” to send one.</span> : undefined}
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
                  <TableHead>EMAIL</TableHead>
                  <TableHead>STATE</TableHead>
                  <TableHead>ROLE</TableHead>
                  <TableHead>INVITED BY</TableHead>
                  <TableHead>SENT</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map((invite) => (
                  <TableRow key={invite.id}>
                    <TableCell className="font-medium">{invite.email}</TableCell>
                    <TableCell>
                      <Lozenge tone={STATE_TONE[invite.state]}>{invite.state}</Lozenge>
                    </TableCell>
                    <TableCell className="capitalize text-muted-foreground">{invite.role}</TableCell>
                    <TableCell className="text-muted-foreground">{invite.invitedBy}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{invite.sentAt}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      <p className="text-xs text-muted-foreground">Invites expire after seven days. Resending replaces the expiry window.</p>
    </div>
  );
}
