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
  const health = await getSystemHealth();
  const databaseUp = health.database === "ok";

  return (
    <>
      <ShellBreadcrumb items={["System admin", "Health"]} />
      <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader
          title="System health"
          meta={health.lastAdminAction ? `Last admin action: ${auditActionLabel(health.lastAdminAction)}` : "No admin actions yet"}
        />

        <section aria-labelledby="services-heading" className="flex flex-col gap-2">
          <h2 id="services-heading" className="text-lg font-semibold">
            Services
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <StatTile
              label="Database"
              value={<Lozenge tone={databaseUp ? "done" : "danger"}>{databaseUp ? "Operational" : "Down"}</Lozenge>}
              hint={databaseUp ? `Answered in ${health.latencyMs} ms` : "The check query failed"}
            />
            <StatTile
              label="Object storage"
              value={
                <Lozenge tone={health.storageReachable ? "done" : "danger"}>
                  {health.storageReachable ? "Reachable" : "Unreachable"}
                </Lozenge>
              }
              hint={health.storageReachable ? "Attachments can be uploaded and read" : "Attachments are unavailable until it responds"}
            />
          </div>
        </section>

        <section aria-labelledby="records-heading" className="flex flex-col gap-2">
          <h2 id="records-heading" className="text-lg font-semibold">
            Records
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile label="Users" value={health.counts.users} />
            <StatTile label="Workspaces" value={health.counts.workspaces} />
            <StatTile label="Issues" value={health.counts.issues} hint="Not counting deleted" />
            <StatTile label="Attachments" value={formatBytes(health.storageBytes)} hint="Ready files only" />
          </div>
        </section>

        <section aria-labelledby="jobs-heading" className="flex flex-col gap-2">
          <h2 id="jobs-heading" className="text-lg font-semibold">
            Background jobs
          </h2>
          {health.jobs.length === 0 ? (
            <EmptyState title="No job data. The job queue has not run yet, or it can't be read." />
          ) : (
            <div className="rounded-lg border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-3">State</TableHead>
                    <TableHead className="pr-3 text-right">Jobs</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {health.jobs.map((job) => (
                    <TableRow key={job.state}>
                      <TableCell className="pl-3">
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
      </main>
    </>
  );
}
