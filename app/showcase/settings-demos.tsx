"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { IconPresetGrid } from "@/components/projects/icon-preset-grid";
import { ProjectIcon } from "@/components/projects/project-icon";
import { InviteDialog } from "@/components/settings/invite-dialog";
import { LargestFilesList } from "@/components/settings/largest-files-list";
import { MembersTable } from "@/components/settings/members-table";
import { PendingInvitesTable } from "@/components/settings/pending-invites-table";
import { StorageBreakdownBar } from "@/components/settings/storage-breakdown-bar";
import type { ProjectIconPreset } from "@/lib/projects/icons";
import { Section } from "./section";

/** Every Settings prototype component, with small illustrative examples. All state is local. */
export default function SettingsShowcase() {
  const t = useTranslations("showcase.settings");
  const [preset, setPreset] = useState<ProjectIconPreset>("rocket");
  return (
    <>
      <Section title={t("sectionProjectIcons")}>
        <div className="flex items-center gap-2">
          <ProjectIcon projectId="demo-a" projectKey="ENG" iconKey={`preset:${preset}`} className="size-10" />
          <ProjectIcon projectId="demo-b" projectKey="AUTH" iconKey={null} className="size-10" />
        </div>
        <IconPresetGrid value={preset} onSelect={setPreset} />
      </Section>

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
    </>
  );
}
