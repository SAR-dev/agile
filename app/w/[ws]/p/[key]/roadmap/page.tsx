import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { IssueKey } from "@/components/ui/issue-meta";
import { Lozenge } from "@/components/ui/lozenge";
import { ResultCount } from "@/components/ui/result-count";
import { getUserTimeZone } from "@/lib/auth/user";
import { formatDate, todayISO } from "@/lib/format/date";
import { countIssues, listIssues } from "@/lib/issues/read-model";
import { getCtx } from "@/lib/permissions/ctx";
import { listReleases } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";

type Props = { params: Promise<{ ws: string; key: string }> };

export const instant = false;

function dayMs(value: string | null): number | null {
  if (!value) return null;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isNaN(ms) ? null : ms;
}

/** Read-only timeline: release bars across their dates plus epic child progress (roadmap Phase 3). */
export default async function RoadmapPage({ params }: Props) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [t, nav, te, locale] = await Promise.all([
    getTranslations("roadmap"),
    getTranslations("nav"),
    getTranslations("enums"),
    getLocale(),
  ]);
  const [releases, issues, totalIssues] = await Promise.all([
    listReleases(ctx, workspace.id, project.key),
    listIssues(ctx, workspace.id, project.key),
    countIssues(ctx, workspace.id, project.key),
  ]);

  const visibleReleases = releases.filter((release) => release.state !== "archived");
  const dated = visibleReleases.flatMap((release) =>
    [dayMs(release.startDate), dayMs(release.releaseDate)].filter((ms): ms is number => ms !== null),
  );
  const rangeStart = dated.length > 0 ? Math.min(...dated) : null;
  const rangeEnd = dated.length > 0 ? Math.max(...dated) : null;
  const span = rangeStart !== null && rangeEnd !== null && rangeEnd > rangeStart ? rangeEnd - rangeStart : null;
  const todayMs = Date.parse(`${todayISO(await getUserTimeZone(ctx.userId))}T00:00:00Z`);
  const todayPercent =
    span && rangeStart !== null && todayMs > rangeStart && todayMs < (rangeEnd ?? 0) ? ((todayMs - rangeStart) / span) * 100 : null;

  const barFor = (release: (typeof visibleReleases)[number]) => {
    const start = dayMs(release.startDate);
    const end = dayMs(release.releaseDate);
    if (start === null || end === null || span === null || rangeStart === null) return null;
    const left = ((start - rangeStart) / span) * 100;
    const width = Math.max(((end - start) / span) * 100, 1.5);
    return { left, width };
  };

  const barClass = (state: string) =>
    state === "released" ? "bg-status-done-bar" : state === "active" ? "bg-status-progress-bar" : "bg-rail";

  const releaseStats = new Map<string, { total: number; done: number }>();
  for (const issue of issues) {
    if (!issue.releaseId) continue;
    const entry = releaseStats.get(issue.releaseId) ?? { total: 0, done: 0 };
    entry.total += 1;
    if (issue.category === "done") entry.done += 1;
    releaseStats.set(issue.releaseId, entry);
  }

  const epics = issues.filter((issue) => issue.typeParentRule === "none");

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("roadmap")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("roadmap")} meta={project.key} />

        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="text-base font-semibold">{t("releasesTitle")}</h2>
          {visibleReleases.length === 0 ? (
            <div className="mt-3">
              <EmptyState title={t("noReleases")} />
            </div>
          ) : (
            <div className="relative mt-4 flex flex-col gap-3">
              {todayPercent !== null ? (
                <div
                  aria-hidden="true"
                  className="absolute inset-y-0 hidden w-px bg-primary/60 sm:block"
                  style={{ left: `calc(13rem + (100% - 13rem) * ${todayPercent / 100})` }}
                />
              ) : null}
              {visibleReleases.map((release) => {
                const bar = barFor(release);
                const stats = releaseStats.get(release.id) ?? { total: 0, done: 0 };
                return (
                  <div key={release.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                    <div className="flex w-full shrink-0 items-start justify-between gap-2 sm:w-52 sm:flex-col sm:items-stretch sm:justify-normal">
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium">{release.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {release.startDate || release.releaseDate
                            ? `${release.startDate ? formatDate(release.startDate, locale) : "…"} → ${release.releaseDate ? formatDate(release.releaseDate, locale) : "…"}`
                            : t("noDates")}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 sm:hidden">
                        <Lozenge>{te(`releaseState.${release.state}`)}</Lozenge>
                        <span className="text-xs text-muted-foreground">{t("issuesCount", stats)}</span>
                      </div>
                    </div>
                    <div className="relative h-6 w-full flex-1 rounded-md bg-muted/60">
                      {bar ? (
                        <div
                          className={`absolute top-1 h-4 rounded-full ${barClass(release.state)}`}
                          style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
                        />
                      ) : (
                        <span className="absolute top-1 left-2 text-xs text-muted-foreground">{t("noDates")}</span>
                      )}
                    </div>
                    <div className="hidden shrink-0 items-center gap-3 sm:flex">
                      <Lozenge>{te(`releaseState.${release.state}`)}</Lozenge>
                      <span className="w-24 shrink-0 text-right text-xs text-muted-foreground">{t("issuesCount", stats)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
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
                  <div key={epic.id} className="flex items-center gap-3 px-3 py-2">
                    <IssueKey projectKey={epic.projectKey} number={epic.number} />
                    <span className="min-w-0 flex-1 truncate text-sm">{epic.title}</span>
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
                    <span className="w-36 shrink-0 text-right text-xs text-muted-foreground">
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
