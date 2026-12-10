import { count, desc, eq, isNotNull } from "drizzle-orm";
import { Building2, Users } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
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
  const [t, nav, locale] = await Promise.all([getTranslations("admin"), getTranslations("nav"), getLocale()]);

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
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("overview")]} />
      <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("systemAdmin")} meta={t("promoteNote")} />

        <div className="grid gap-3 sm:grid-cols-2">
          <StatTile
            label={nav("users")}
            icon={<Users />}
            value={userTotals?.n ?? 0}
            hint={t("usersHint", { admins: adminTotals?.n ?? 0, deactivated: deactivatedTotals?.n ?? 0 })}
          />
          <StatTile
            label={nav("workspaces")}
            icon={<Building2 />}
            value={workspaceTotals?.n ?? 0}
            hint={t("archivedHint", { count: archivedTotals?.n ?? 0 })}
          />
        </div>

        <section aria-labelledby="audit-heading" className="flex flex-col gap-2">
          <h2 id="audit-heading" className="text-lg font-semibold">
            {t("recentActivity")}
          </h2>
          {audit.length === 0 ? (
            <EmptyState title={t("noAudit")} />
          ) : (
            <div className="rounded-lg border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>{t("action")}</TableHead>
                    <TableHead>{t("target")}</TableHead>
                    <TableHead className="max-sm:hidden">{t("by")}</TableHead>
                    <TableHead className="text-right">{t("when")}</TableHead>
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
                        {formatDateTime(entry.createdAt.toISOString(), locale)}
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
