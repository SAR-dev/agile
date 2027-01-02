import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ReadOnlyNotice } from "@/components/system/info-box";
import { getCtx } from "@/lib/permissions/ctx";
import { listPlaces } from "@/lib/places/service";
import * as workspaceService from "@/lib/workspaces/service";
import { PlacesClient } from "./places-client";

export const instant = false;

export default async function PlacesSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, nav] = await Promise.all([getTranslations("places"), getTranslations("nav")]);
  const places = await listPlaces(ctx, workspace.id, { includeArchived: true });

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("settings"), nav("places")]} />
      <PageHeader title={nav("places")} meta={t("hint")} />
      <PageBody>
        {workspace.role === "member" ? <ReadOnlyNotice reasonKey="readOnlyReasonPlaces" /> : null}
        <PlacesClient workspaceId={workspace.id} places={places} canManage={workspace.role === "owner"} />
      </PageBody>
    </>
  );
}
