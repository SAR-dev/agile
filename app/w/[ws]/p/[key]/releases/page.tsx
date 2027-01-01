import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageBody } from "@/components/shell/page-header";
import { ProjectPageHeader } from "@/components/shell/project-page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Lozenge } from "@/components/ui/lozenge";
import { Progress } from "@/components/ui/progress";
import { formatDate } from "@/lib/format/date";
import { isProjectLead } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { listReleases, releaseTicketCounts } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";

type Props = { params: Promise<{ ws: string; key: string }> };

const RELEASE_TONES = { planned: "neutral", active: "progress", released: "done", archived: "neutral" } as const;

export const instant = false;

/** Read-only release list with ship progress; creating and editing stays in Project settings. */
export default async function ReleasesPage({ params }: Props) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const base = `/w/${workspace.slug}/p/${project.key}`;
  const canManage = isProjectLead(ctx, workspace.id, project.id);

  const [releases, counts, t, nav, te, locale] = await Promise.all([
    listReleases(ctx, workspace.id, project.key),
    releaseTicketCounts(ctx, workspace.id, project.key),
    getTranslations("releases"),
    getTranslations("nav"),
    getTranslations("enums"),
    getLocale(),
  ]);

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("releases")]} />
      <ProjectPageHeader
        section="releases"
        nav={nav}
        workspaceSlug={ws}
        projectKey={project.key}
        wide
        meta={t("meta", { count: releases.length })}
        actions={
          canManage ? (
            <Button asChild variant="secondary" size="sm">
              <Link href={`${base}/settings`}>{t("manage")}</Link>
            </Button>
          ) : undefined
        }
      />
      <PageBody wide>
        {releases.length === 0 ? (
          <EmptyState
            title={t("empty")}
            action={
              canManage ? (
                <Button asChild variant="secondary" size="sm">
                  <Link href={`${base}/settings`}>{t("manage")}</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
            {releases.map((release) => {
              const progress = counts.get(release.id) ?? { total: 0, done: 0 };
              return (
                <div key={release.id} className="flex flex-wrap items-center gap-3 p-3">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{release.name}</span>
                  <Lozenge tone={RELEASE_TONES[release.state]}>{te(`releaseState.${release.state}`)}</Lozenge>
                  <span className="w-24 text-right text-xs text-muted-foreground">
                    {release.releaseDate ? formatDate(release.releaseDate, locale) : t("noDate")}
                  </span>
                  <div className="flex w-44 items-center gap-2">
                    <Progress value={progress.done} max={Math.max(progress.total, 1)} aria-label={t("progress")} className="flex-1" />
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">
                      {progress.done}/{progress.total}
                    </span>
                  </div>
                  <Button asChild variant="ghost" size="sm">
                    <Link href={`${base}/tickets?release=${release.id}`}>{t("viewTickets")}</Link>
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </PageBody>
    </>
  );
}
