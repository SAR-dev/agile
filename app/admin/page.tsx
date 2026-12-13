import { Building2, Users } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { StatTile } from "@/components/ui/stat-tile";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getAdminOverview } from "@/lib/admin/service";
import { formatDateTime } from "@/lib/format/date";
import { requireAdminPage } from "./_guard";
import { auditActionLabel, auditTarget } from "./audit-labels";

/** Read-only overview for system admins. Role changes stay CLI-only. */
export const instant = false;

export default async function AdminPage() {
  const ctx = await requireAdminPage();
  const [t, nav, locale] = await Promise.all([getTranslations("admin"), getTranslations("nav"), getLocale()]);
  const { userTotal, adminTotal, deactivatedTotal, workspaceTotal, archivedTotal, audit } = await getAdminOverview(ctx);

  return (
    <>
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("overview")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("systemAdmin")} meta={t("promoteNote")} />

        <div className="grid gap-3 sm:grid-cols-2">
          <StatTile
            label={nav("users")}
            icon={<Users />}
            value={userTotal}
            hint={t("usersHint", { admins: adminTotal, deactivated: deactivatedTotal })}
          />
          <StatTile
            label={nav("workspaces")}
            icon={<Building2 />}
            value={workspaceTotal}
            hint={t("archivedHint", { count: archivedTotal })}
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
      </div>
    </>
  );
}
