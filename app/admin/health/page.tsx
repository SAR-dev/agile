import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Lozenge } from "@/components/ui/lozenge";
import { getSystemHealth } from "@/lib/admin/health";
import { formatBytes } from "@/lib/format/bytes";
import { requireAdminPage } from "../_guard";

export const instant = false;

export default async function AdminHealthPage() {
  await requireAdminPage();
  const health = await getSystemHealth();

  return (
    <>
      <ShellBreadcrumb items={["System admin", "Health"]} />
      <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title="System health" meta="Live instance statistics" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-[11px] text-muted-foreground uppercase">Database</p>
            <p className="mt-1 text-lg font-semibold">{health.database === "ok" ? "OK" : "Down"}</p>
            <p className="text-xs text-muted-foreground">{health.latencyMs} ms</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-[11px] text-muted-foreground uppercase">Object storage</p>
            <p className="mt-1 text-lg font-semibold">{health.storageReachable ? "Reachable" : "Unreachable"}</p>
            <p className="text-xs text-muted-foreground">{formatBytes(health.storageBytes)} in ready attachments</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-[11px] text-muted-foreground uppercase">Records</p>
            <p className="mt-1 text-lg font-semibold">
              {health.counts.users} users · {health.counts.workspaces} workspaces
            </p>
            <p className="text-xs text-muted-foreground">{health.counts.issues} issues</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-[11px] text-muted-foreground uppercase">Last admin action</p>
            <p className="mt-1 font-mono text-sm">{health.lastAdminAction ?? "—"}</p>
          </div>
        </div>
        <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
          <h2 className="text-base font-semibold">Background jobs</h2>
          {health.jobs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No job data available.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {health.jobs.map((job) => (
                <li key={job.state} className="flex items-center gap-2 rounded-lg border border-border px-2 py-1 text-xs">
                  <span>{job.state}</span>
                  <Lozenge>{job.count}</Lozenge>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}
