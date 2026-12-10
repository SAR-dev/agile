"use client";

import { useTranslations } from "next-intl";
import { DangerZone } from "@/components/settings/danger-zone";
import { InviteDialog } from "@/components/settings/invite-dialog";
import { LargestFilesList } from "@/components/settings/largest-files-list";
import { MembersTable } from "@/components/settings/members-table";
import { PendingInvitesTable } from "@/components/settings/pending-invites-table";
import { StorageBreakdownBar } from "@/components/settings/storage-breakdown-bar";
import { Section } from "./section";

/** Every Settings prototype component, with small illustrative examples. All state is local. */
export default function SettingsShowcase() {
  const t = useTranslations("showcase.settings");
  return (
    <>
      <Section title={t("sectionMembers")}>
        <div className="flex justify-start">
          <InviteDialog />
        </div>
        <MembersTable />
        <p className="text-xs text-muted-foreground">{t("membersHint")}</p>
      </Section>

      <Section title={t("sectionInvitations")}>
        <PendingInvitesTable />
      </Section>

      <Section title={t("sectionStorage")}>
        <StorageBreakdownBar />
        <LargestFilesList />
      </Section>

      <Section title={t("sectionDangerZone")}>
        <DangerZone />
      </Section>
    </>
  );
}
