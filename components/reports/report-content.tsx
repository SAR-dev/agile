import { getTranslations } from "next-intl/server";
import { ReportFilterBar } from "@/components/reports/report-filter-bar";
import { ReportSection } from "@/components/reports/report-sections";
import type { Ctx } from "@/lib/permissions/can";
import { getAnalytics } from "@/lib/reports/analytics";
import type { ReportQuery } from "@/lib/reports/report-query";

/**
 * Filters, the chosen report and the methodology note: everything the workspace
 * and project Reports pages share. `projectKey` scopes it to one project and
 * removes the project selector.
 */
export async function ReportContent({
  ctx,
  workspaceId,
  workspaceSlug,
  query,
  projectKey,
}: {
  ctx: Ctx;
  workspaceId: string;
  workspaceSlug: string;
  query: ReportQuery;
  projectKey?: string;
}) {
  const t = await getTranslations("reports");
  const data = await getAnalytics(ctx, workspaceId, {
    workspaceSlug,
    projectKey: query.projectKey,
    typeKey: query.typeKey,
    assigneeId: query.assigneeId,
    from: query.from,
    to: query.toExclusive,
  });

  const agingRows = data.aging.flatMap((group) =>
    group.items.map((item) => [item.key, item.title, group.statusName, item.assignee?.name ?? "", item.ageDays]),
  );
  const throughputRows = data.throughput.points.map((point) => [
    point.week,
    point.total,
    ...data.throughput.types.map((type) => point.byType[type.key] ?? 0),
  ]);

  return (
    <>
      <ReportFilterBar
        workspaceSlug={workspaceSlug}
        projectKey={projectKey}
        view={query.view}
        projects={projectKey ? [] : data.options.projects.map((p) => ({ value: p.key, label: `${p.key} · ${p.name}` }))}
        types={data.options.types.map((type) => ({ value: type.key, label: type.name }))}
        people={data.options.people.map((person) => ({ value: person.id, label: person.name }))}
        initial={query.initial}
      />
      {data.filters.truncated ? (
        <p className="text-xs text-muted-foreground">{t("truncatedNote", { count: data.filters.totalTickets })}</p>
      ) : null}

      <ReportSection view={query.view} data={data} agingRows={agingRows} throughputRows={throughputRows} />

      <p className="text-xs text-muted-foreground">{t("methodologyNote")}</p>
    </>
  );
}
