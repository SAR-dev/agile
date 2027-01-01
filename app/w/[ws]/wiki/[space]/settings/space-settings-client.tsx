"use client";

import { useTranslations } from "next-intl";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { SpaceAccessSection } from "./space-access-section";
import { SpaceArchivedPages } from "./space-archived-pages";
import { SpaceDangerZone } from "./space-danger-zone";
import { SpaceGeneralSettings } from "./space-general-settings";
import type { SpaceSettingsClientProps } from "./space-settings-shared";
import { SpaceTemplatesSection } from "./space-templates-section";

export function SpaceSettingsClient(props: SpaceSettingsClientProps) {
  const { workspaceSlug, workspaceId, spaceKey, canManage } = props;
  const t = useTranslations("spaceSettings");

  return (
    <>
      <PageHeader title={t("title")} meta={spaceKey} />
      <PageBody className="max-w-[880px] gap-6">
        {!canManage ? (
          <Alert variant="info">
            <AlertTitle>{t("viewOnlyTitle")}</AlertTitle>
            <AlertDescription>{t("viewOnlyDescription")}</AlertDescription>
          </Alert>
        ) : null}

        <SpaceGeneralSettings
          workspaceId={workspaceId}
          spaceKey={spaceKey}
          spaceName={props.spaceName}
          description={props.description}
          icon={props.icon}
          defaultAccess={props.defaultAccess}
          canManage={canManage}
        />

        {/* Members and archived pages are only loaded for space admins. */}
        {canManage ? (
          <>
            <SpaceAccessSection
              workspaceSlug={workspaceSlug}
              workspaceId={workspaceId}
              spaceKey={spaceKey}
              members={props.members}
              canManage={canManage}
            />

            <SpaceArchivedPages workspaceId={workspaceId} spaceKey={spaceKey} archivedPages={props.archivedPages} canManage={canManage} />
          </>
        ) : null}

        <SpaceTemplatesSection
          workspaceId={workspaceId}
          workspaceSlug={workspaceSlug}
          spaceKey={spaceKey}
          canManage={canManage}
          canManageTemplates={props.canManageTemplates}
          templates={props.templates}
        />

        <SpaceDangerZone
          workspaceSlug={workspaceSlug}
          workspaceId={workspaceId}
          spaceKey={spaceKey}
          spaceName={props.spaceName}
          archived={props.archived}
          canManage={canManage}
        />
      </PageBody>
    </>
  );
}
