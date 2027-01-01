import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageBody } from "@/components/shell/page-header";
import { ProjectPageHeader } from "@/components/shell/project-page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { diffBaseline, listBaselines } from "@/lib/tickets/baselines";
import * as workspaceService from "@/lib/workspaces/service";
import { BaselinesClient } from "./baselines-client";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<{ baseline?: string | string[] }>;
};

export const instant = false;

/** Baselines (D4): snapshots of filtered ticket sets with added/removed/changed diffs. */
export default async function BaselinesPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [baselines, nav, t] = await Promise.all([
    listBaselines(ctx, workspace.id, key),
    getTranslations("nav"),
    getTranslations("ticketsPage"),
  ]);
  const rawSelected = (await searchParams).baseline;
  const selectedId = Array.isArray(rawSelected) ? (rawSelected[0] ?? null) : (rawSelected ?? null);
  const diff = selectedId ? await diffBaseline(ctx, workspace.id, key, selectedId).catch(() => null) : null;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("baselines")]} />
      <ProjectPageHeader section="baselines" nav={nav} workspaceSlug={ws} projectKey={project.key} wide meta={t("baselinesHint")} />
      <PageBody wide>
        <BaselinesClient
          workspaceId={workspace.id}
          projectKey={project.key}
          baselines={baselines.map((row) => ({ ...row, canDelete: row.mine || workspace.role === "owner" }))}
          selectedId={diff?.baseline.id ?? null}
          diff={diff}
        />
      </PageBody>
    </>
  );
}
