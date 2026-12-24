import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ReportFilterBar } from "@/components/reports/report-filter-bar";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { reportViewFromParam } from "@/lib/nav/views";
import { getCtx } from "@/lib/permissions/ctx";
import { getAnalytics } from "@/lib/reports/analytics";
import * as workspaceService from "@/lib/workspaces/service";
import { ReportSection } from "./report-sections";

export const instant = false;

const DAY_MS = 86_400_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function dayStart(value: string | undefined, fallback: Date): Date {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ ws: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());

  const query = await searchParams;
  const param = (key: string) => (typeof query[key] === "string" ? (query[key] as string) : undefined);
  const view = reportViewFromParam(param("view"));
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const to = dayStart(param("to"), today);
  let from = dayStart(param("from"), new Date(to.getTime() - 89 * DAY_MS));
  if (from > to) from = to;
  if (to.getTime() - from.getTime() > 366 * DAY_MS) from = new Date(to.getTime() - 366 * DAY_MS);
  const toExclusive = new Date(to.getTime() + DAY_MS);
  const assigneeParam = param("assignee");

  const [t, nav] = await Promise.all([getTranslations("reports"), getTranslations("nav")]);
  const data = await getAnalytics(ctx, workspace.id, {
    workspaceSlug: ws,
    projectKey: param("project") ?? null,
    typeKey: param("type") ?? null,
    assigneeId: assigneeParam && UUID_RE.test(assigneeParam) ? assigneeParam : null,
    from,
    to: toExclusive,
  });

  const _fmtDays = (value: number | null) => (value === null ? "—" : String(value));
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
      <ShellBreadcrumb items={[workspace.name, nav("reports")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={t("title")} meta={t("meta")} />
        <ReportFilterBar
          workspaceSlug={ws}
          view={view}
          projects={data.options.projects.map((p) => ({ value: p.key, label: `${p.key} · ${p.name}` }))}
          types={data.options.types.map((type) => ({ value: type.key, label: type.name }))}
          people={data.options.people.map((person) => ({ value: person.id, label: person.name }))}
          initial={{
            project: param("project") ?? "",
            type: param("type") ?? "",
            assignee: assigneeParam ?? "",
            from: from.toISOString().slice(0, 10),
            to: to.toISOString().slice(0, 10),
          }}
        />
        {data.filters.truncated ? (
          <p className="text-xs text-muted-foreground">{t("truncatedNote", { count: data.filters.totalTickets })}</p>
        ) : null}

        <ReportSection view={view} data={data} agingRows={agingRows} throughputRows={throughputRows} />

        <p className="text-xs text-muted-foreground">{t("methodologyNote")}</p>
      </div>
    </>
  );
}
