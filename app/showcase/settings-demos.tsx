"use client";

import { DangerZone } from "@/components/settings/danger-zone";
import { InviteDialog } from "@/components/settings/invite-dialog";
import { LargestFilesList } from "@/components/settings/largest-files-list";
import { MembersTable } from "@/components/settings/members-table";
import { PendingInvitesTable } from "@/components/settings/pending-invites-table";
import { StorageBreakdownBar } from "@/components/settings/storage-breakdown-bar";
import { Section } from "./section";

/** Every Settings prototype component, with small illustrative examples. All state is local. */
export default function SettingsShowcase() {
  return (
    <>
      <Section title="Settings: members">
        <div className="flex justify-start">
          <InviteDialog />
        </div>
        <MembersTable />
        <p className="text-xs text-muted-foreground">Change a role inline or remove a member. Invitations use a separate table below.</p>
      </Section>

      <Section title="Settings: pending invitations">
        <PendingInvitesTable />
      </Section>

      <Section title="Settings: storage">
        <StorageBreakdownBar />
        <LargestFilesList />
      </Section>

      <Section title="Settings: danger zone">
        <DangerZone />
      </Section>
    </>
  );
}
