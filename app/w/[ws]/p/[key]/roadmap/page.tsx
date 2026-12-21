import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { GanttTimeline } from "@/components/projects/gantt/gantt-timeline";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { IssueKey } from "@/components/ui/issue-meta";
import { ResultCount } from "@/components/ui/result-count";
import { getUserTimeZone } from "@/lib/auth/user";
import { formatDate, todayISO } from "@/lib/format/date";
import { countIssues, listIssues } from "@/lib/issues/read-model";
import { listBlocksBetween } from "@/lib/issues/reschedule";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { listReleases } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";

type Props = { params: Promise<{ ws: string; key: string }> };

export const instant = false;

/** Interactive Gantt timeline (releases, epics, dated issues) plus epic child progress. */
export default async function RoadmapPage({ params }: Props) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [t, nav, locale] = await Promise.all([getTranslations("roadmap"), getTranslations("nav"), getLocale()]);
  const [releases, issues, totalIssues] = await Promise.all([
    listReleases(ctx, workspace.id, project.key),
    listIssues(ctx, workspace.id, project.key, { limit: 200 }),
    countIssues(ctx, workspace.id, project.key),
  ]);
  const links = await listBlocksBetween(
    ctx,
    workspace.id,
    issues.map((issue) => issue.id),
  );
  const todayIso = todayISO(await getUserTimeZone(ctx.userId));
  const canEdit = can(ctx, "issue:edit", { workspaceId: workspace.id, projectId: project.id });

  const visibleReleases = releases.filter((release) => release.state !== "archived");
  const epics = issues.filter((issue) => issue.typeParentRule === "none");

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("roadmap")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("roadmap")} meta={project.key} />

        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="text-base font-semibold">{t("timelineTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("timelineHint")}</p>
          <div className="mt-3">
            <GanttTimeline
              workspaceId={workspace.id}
              canEdit={canEdit}
              todayIso={todayIso}
              issues={issues.map((issue) => ({
                id: issue.id,
                key: issue.key,
                title: issue.title,
                category: issue.category,
                typeParentRule: issue.typeParentRule,
                parentId: issue.parentId,
                startDate: issue.startDate,
                dueDate: issue.dueDate,
                releaseId: issue.releaseId,
                childDone: issue.childDone,
                childTotal: issue.childTotal,
                updatedAt: issue.updatedAt,
              }))}
              releases={visibleReleases.map((release) => ({
                id: release.id,
                name: release.name,
                state: release.state,
                startDate: release.startDate,
                releaseDate: release.releaseDate,
              }))}
              links={links}
            />
          </div>
          {visibleReleases.length > 0 ? (
            <ul className="mt-3 flex flex-col gap-1 text-xs text-muted-foreground">
              {visibleReleases.map((release) => (
                <li key={release.id}>
                  <span className="font-medium text-foreground">{release.name}</span>:{" "}
                  {release.startDate || release.releaseDate
                    ? `${release.startDate ? formatDate(release.startDate, locale) : "…"} → ${release.releaseDate ? formatDate(release.releaseDate, locale) : "…"}`
                    : t("noDates")}
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="text-base font-semibold">{t("epicsTitle")}</h2>
          {epics.length === 0 ? (
            <div className="mt-3">
              <EmptyState title={t("noEpics")} />
            </div>
          ) : (
            <div className="mt-3 divide-y divide-border rounded-lg border border-border">
              {epics.map((epic) => {
                const percent = epic.childTotal > 0 ? Math.round((epic.childDone / epic.childTotal) * 100) : 0;
                return (
                  <div key={epic.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 sm:flex-nowrap">
                    <IssueKey projectKey={epic.projectKey} number={epic.number} />
                    <span className="min-w-0 flex-1 truncate text-sm max-sm:order-last max-sm:basis-full">{epic.title}</span>
                    <div
                      role="progressbar"
                      aria-label={epic.title}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={percent}
                      className="hidden h-1.5 w-40 shrink-0 rounded-full bg-rail sm:block"
                    >
                      <div className="h-full rounded-full bg-status-done-bar" style={{ width: `${percent}%` }} />
                    </div>
                    <span className="w-36 shrink-0 text-right max-sm:ml-auto text-xs text-muted-foreground">
                      {t("childrenCount", { done: epic.childDone, total: epic.childTotal })}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
        {totalIssues > issues.length ? <ResultCount shown={issues.length} total={totalIssues} /> : null}
      </div>
    </>
  );
}
