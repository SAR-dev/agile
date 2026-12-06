"use client";

import { AiSettingsSwitchRows } from "@/components/settings/ai-settings-switch-rows";
import { AiUsageTable } from "@/components/settings/ai-usage-table";
import { BudgetMeter } from "@/components/settings/budget-meter";
import { DangerZone } from "@/components/settings/danger-zone";
import { IndexingStatus } from "@/components/settings/indexing-status";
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

      <Section title="Settings: AI — switches and budget">
        <AiSettingsSwitchRows />
        <div className="grid gap-3 md:grid-cols-2">
          <BudgetMeter />
          <BudgetMeter used={960} limit={1000} label="Near-limit example" period="Resets tomorrow" />
        </div>
      </Section>

      <Section title="Settings: AI — indexing and usage">
        <IndexingStatus />
        <IndexingStatus initialStatus="error" documents={1180} chunks={17420} lastIndexed="2 days ago" />
        <AiUsageTable />
      </Section>

      <Section title="Settings: danger zone">
        <DangerZone />
      </Section>
    </>
  );
}
