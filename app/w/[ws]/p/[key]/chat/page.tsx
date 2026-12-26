import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ProjectChat } from "@/components/projects/project-chat";
import { ProjectChatActions } from "@/components/projects/project-chat-actions";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import * as aiSettings from "@/lib/ai/settings-service";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { listTickets } from "@/lib/tickets/read-model-list";
import * as workspaceService from "@/lib/workspaces/service";

export default async function ProjectChatPage({ params }: { params: Promise<{ ws: string; key: string }> }) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const aiConfig = await aiSettings.getSettings(workspace.id);
  const aiEnabled = aiConfig.enabled && can(ctx, "ai:use", { workspaceId: workspace.id, projectId: project.id });
  if (!aiEnabled) notFound();
  const [sampleRows, t] = await Promise.all([
    listTickets(ctx, workspace.id, project.key, { openOnly: true, limit: 1 }).catch(() => []),
    getTranslations("projectChat"),
  ]);
  return (
    <div className="flex h-[calc(100dvh-44px-var(--banner-height))] min-h-[480px] w-full flex-col p-5">
      <ShellBreadcrumb items={[workspace.name, project.key, t("title")]} />
      <div className="mx-auto flex w-full max-w-3xl min-h-0 flex-1 flex-col">
        <PageHeader
          title={t("title")}
          actions={
            <>
              <ProjectChatActions />
              <Button asChild variant="secondary" size="sm">
                <Link href={`/w/${workspace.slug}/p/${project.key}/board`}>
                  <ArrowLeft className="size-4" aria-hidden="true" /> {t("backToBoard")}
                </Link>
              </Button>
            </>
          }
        />
        <div className="mt-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card">
          <ProjectChat sampleTicketKey={sampleRows[0]?.key ?? null} />
        </div>
      </div>
    </div>
  );
}
