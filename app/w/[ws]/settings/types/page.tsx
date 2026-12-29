import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ReadOnlyNotice } from "@/components/system/info-box";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { listStatuses } from "@/lib/workspaces/statuses";
import { listTypes } from "@/lib/workspaces/ticket-types";
import { listTransitions } from "@/lib/workspaces/transitions";
import { TransitionsClient } from "./transitions-client";
import { TypesClient } from "./types-client";

export const instant = false;

export default async function TypesSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, nav] = await Promise.all([getTranslations("workspace"), getTranslations("nav")]);
  const types = await listTypes(ctx, workspace.id, { includeArchived: true });
  const [statuses, transitions] = await Promise.all([listStatuses(ctx, workspace.id), listTransitions(ctx, workspace.id)]);

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("settings"), nav("types")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("types")} meta={t("typesHint")} />
        {workspace.role === "member" ? <ReadOnlyNotice reasonKey="readOnlyReasonTypes" /> : null}
        <TypesClient slug={workspace.slug} initial={types} canManage={workspace.role === "owner"} />
        <TransitionsClient
          slug={workspace.slug}
          types={types.filter((type) => !type.archived).map((type) => ({ id: type.id, key: type.key, name: type.name }))}
          statuses={statuses.map((status) => ({ id: status.id, key: status.key, name: status.name }))}
          initial={transitions}
          canManage={workspace.role === "owner"}
        />
      </div>
    </>
  );
}
