import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ReadOnlyNotice } from "@/components/system/info-box";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { listTypes } from "@/lib/workspaces/ticket-types";
import { TypesClient } from "./types-client";

export const instant = false;

export default async function TypesSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, nav] = await Promise.all([getTranslations("workspace"), getTranslations("nav")]);
  const types = await listTypes(ctx, workspace.id, { includeArchived: true });

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("settings"), nav("types")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("types")} meta={t("typesHint")} />
        {workspace.role === "member" ? <ReadOnlyNotice reasonKey="readOnlyReasonTypes" /> : null}
        <TypesClient slug={workspace.slug} initial={types} canManage={workspace.role === "owner"} />
        <p className="text-sm text-muted-foreground">
          {t("typesWorkflowsHint")}{" "}
          <Link className="text-primary hover:underline" href={`/w/${workspace.slug}/settings/workflows`}>
            {nav("workflows")}
          </Link>
        </p>
      </div>
    </>
  );
}
