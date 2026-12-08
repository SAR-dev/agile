import { count, desc, eq, isNotNull } from "drizzle-orm";
import { Building2, Users } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { StatTile } from "@/components/ui/stat-tile";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { users } from "@/db/schema/identity";
import { workspaces } from "@/db/schema/workspaces";
import { formatDateTime } from "@/lib/format/date";
import { requireAdminPage } from "./_guard";
import { auditActionLabel, auditTarget } from "./audit-labels";

/** Read-only overview for system admins. Role changes stay CLI-only. */
export const instant = false;

export default async function AdminPage() {
  await requireAdminPage();

  const [[userTotals], [adminTotals], [deactivatedTotals], [workspaceTotals], [archivedTotals], audit] = await Promise.all([
    db.select({ n: count() }).from(users),
    db.select({ n: count() }).from(users).where(eq(users.systemRole, "admin")),
    db.select({ n: count() }).from(users).where(isNotNull(users.deactivatedAt)),
    db.select({ n: count() }).from(workspaces),
    db.select({ n: count() }).from(workspaces).where(isNotNull(workspaces.archivedAt)),
    db
      .select({
        id: adminAudit.id,
        action: adminAudit.action,
        targetType: adminAudit.targetType,
        detail: adminAudit.detail,
        createdAt: adminAudit.createdAt,
        actorName: users.name,
      })
      .from(adminAudit)
      .leftJoin(users, eq(adminAudit.actorId, users.id))
      .orderBy(desc(adminAudit.createdAt))
      .limit(20),
  ]);

  return (
    <>
      <ShellBreadcrumb items={["System admin", "Overview"]} />
      <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title="System admin" meta="Promote and demote admins with the CLI on the server." />

        <div className="grid gap-3 sm:grid-cols-2">
          <StatTile
            label="Users"
            icon={<Users />}
            value={userTotals?.n ?? 0}
            hint={`${adminTotals?.n ?? 0} system admin${adminTotals?.n === 1 ? "" : "s"} · ${deactivatedTotals?.n ?? 0} deactivated`}
          />
          <StatTile label="Workspaces" icon={<Building2 />} value={workspaceTotals?.n ?? 0} hint={`${archivedTotals?.n ?? 0} archived`} />
        </div>

        <section aria-labelledby="audit-heading" className="flex flex-col gap-2">
          <h2 id="audit-heading" className="text-lg font-semibold">
            Recent admin activity
          </h2>
          {audit.length === 0 ? (
            <EmptyState title="No admin actions recorded yet. Changes made from these pages and the CLI appear here." />
          ) : (
            <div className="rounded-lg border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Action</TableHead>
                    <TableHead>Target</TableHead>
                    <TableHead className="max-sm:hidden">By</TableHead>
                    <TableHead className="text-right">When</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {audit.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="font-medium">{auditActionLabel(entry.action)}</TableCell>
                      <TableCell className="max-w-56 truncate text-muted-foreground">
                        {auditTarget(entry.targetType, entry.detail)}
                      </TableCell>
                      <TableCell className="text-muted-foreground max-sm:hidden">{entry.actorName ?? "CLI"}</TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground">
                        {formatDateTime(entry.createdAt.toISOString())}
                      </TableCell>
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
