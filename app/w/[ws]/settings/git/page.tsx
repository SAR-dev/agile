import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ReadOnlyNotice } from "@/components/system/info-box";
import { env } from "@/lib/env";
import { listGitConnections, listRepositoryMappings } from "@/lib/integrations/connections";
import { listIntegrationDeliveries } from "@/lib/integrations/delivery-log";
import { listIntegrationEndpoints } from "@/lib/integrations/endpoints";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";
import { GitConnectionsClient } from "../webhooks/git-connections-client";
import { IntegrationEndpointsClient } from "../webhooks/integration-endpoints-client";

export const instant = false;

export default async function GitSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, nav] = await Promise.all([getTranslations("workspace"), getTranslations("nav")]);
  const canManage = workspace.role === "owner";
  const [endpoints, inbound, gitConnections, repoMappings, projects] = canManage
    ? await Promise.all([
        listIntegrationEndpoints(ctx, workspace.id),
        listIntegrationDeliveries(ctx, workspace.id),
        listGitConnections(ctx, workspace.id),
        listRepositoryMappings(ctx, workspace.id),
        projectService.listForWorkspace(ctx, workspace.id),
      ])
    : [[], [], [], [], []];

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("settings"), nav("git")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("git")} meta={t("gitPageHint")} />
        {workspace.role === "member" ? <ReadOnlyNotice reasonKey="readOnlyReasonWebhooks" /> : null}
        {canManage ? (
          <GitConnectionsClient
            slug={workspace.slug}
            initialConnections={gitConnections}
            initialMappings={repoMappings}
            projects={projects.map((project) => ({ key: project.key, name: project.name }))}
            githubAppConfigured={Boolean(env.GITHUB_APP_ID && env.GITHUB_APP_PRIVATE_KEY)}
          />
        ) : null}
        {canManage ? <IntegrationEndpointsClient slug={workspace.slug} initial={endpoints} deliveries={inbound} /> : null}
      </div>
    </>
  );
}
