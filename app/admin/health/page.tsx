import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { Lozenge } from "@/components/ui/lozenge";
import { StatTile } from "@/components/ui/stat-tile";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSystemHealth } from "@/lib/admin/health";
import { formatBytes } from "@/lib/format/bytes";
import { requireAdminPage } from "../_guard";
import { auditActionLabel } from "../audit-labels";

export const instant = false;

export default async function AdminHealthPage() {
  await requireAdminPage();
  const [t, nav, health] = await Promise.all([getTranslations("admin"), getTranslations("nav"), getSystemHealth()]);
  const databaseUp = health.database === "ok";

  return (
    <>
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("health")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader
          title={t("systemHealth")}
          meta={health.lastAdminAction ? t("lastAdminAction", { label: auditActionLabel(health.lastAdminAction) }) : t("noAdminActions")}
        />

        <section aria-labelledby="services-heading" className="flex flex-col gap-2">
          <h2 id="services-heading" className="text-lg font-semibold">
            {t("services")}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <StatTile
              label={t("database")}
              value={<Lozenge tone={databaseUp ? "done" : "danger"}>{databaseUp ? t("operational") : t("down")}</Lozenge>}
              hint={databaseUp ? t("databaseLatency", { ms: health.latencyMs }) : t("databaseFailed")}
            />
            <StatTile
              label={t("objectStorage")}
              value={
                <Lozenge tone={health.storageReachable ? "done" : "danger"}>
                  {health.storageReachable ? t("reachable") : t("unreachable")}
                </Lozenge>
              }
              hint={health.storageReachable ? t("storageHint") : t("storageUnavailable")}
            />
          </div>
        </section>

        <section aria-labelledby="records-heading" className="flex flex-col gap-2">
          <h2 id="records-heading" className="text-lg font-semibold">
            {t("records")}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile label={nav("users")} value={health.counts.users} />
            <StatTile label={nav("workspaces")} value={health.counts.workspaces} />
            <StatTile label={nav("tickets")} value={health.counts.tickets} hint={t("notCountingDeleted")} />
            <StatTile label={t("attachments")} value={formatBytes(health.storageBytes)} hint={t("readyFilesOnly")} />
          </div>
        </section>

        <section aria-labelledby="jobs-heading" className="flex flex-col gap-2">
          <h2 id="jobs-heading" className="text-lg font-semibold">
            {t("backgroundJobs")}
          </h2>
          {health.jobsError ? (
            <p role="alert" className="text-sm text-destructive">
              {t("jobsUnavailable")}: {health.jobsError}
            </p>
          ) : health.jobs.length === 0 ? (
            <EmptyState title={t("noJobData")} />
          ) : (
            <div className="rounded-lg border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-3">{t("jobName")}</TableHead>
                    <TableHead>{t("state")}</TableHead>
                    <TableHead className="pr-3 text-right">{t("jobs")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {health.jobs.map((job) => (
                    <TableRow key={`${job.name}:${job.state}`}>
                      <TableCell className="max-w-56 truncate pl-3">{job.name}</TableCell>
                      <TableCell>
                        <Lozenge tone={job.state === "failed" ? "danger" : job.state === "completed" ? "done" : "neutral"}>
                          {job.state}
                        </Lozenge>
                      </TableCell>
                      <TableCell className="pr-3 text-right tabular-nums">{job.count}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
