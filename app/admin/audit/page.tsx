import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listAudit } from "@/lib/admin/audit";
import { formatDateTime } from "@/lib/format/date";
import { requireAdminPage } from "../_guard";
import { auditActionLabel, auditTarget } from "../audit-labels";

export const instant = false;

export default async function AdminAuditPage({ searchParams }: { searchParams: Promise<{ action?: string }> }) {
  const ctx = await requireAdminPage();
  const { action } = await searchParams;
  const [t, nav, locale] = await Promise.all([getTranslations("admin"), getTranslations("nav"), getLocale()]);
  const rows = await listAudit(ctx, { action: action ?? null });

  return (
    <>
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("auditLog")]} />
      <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("auditLog")} meta={t("auditHint")} />

        <form method="get" className="flex flex-wrap items-center gap-2">
          <Input
            name="action"
            defaultValue={action ?? ""}
            placeholder={t("filterByAction")}
            aria-label={t("filterByAction")}
            className="w-72"
          />
          <Button type="submit" variant="secondary">
            {t("applyFilter")}
          </Button>
          {action ? (
            <Button variant="ghost" asChild>
              <Link href="/admin/audit">{t("clearFilters")}</Link>
            </Button>
          ) : null}
        </form>

        {rows.length === 0 ? (
          <EmptyState title={t("noAudit")} />
        ) : (
          <div className="rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-3">{t("when")}</TableHead>
                  <TableHead>{t("by")}</TableHead>
                  <TableHead>{t("action")}</TableHead>
                  <TableHead>{t("target")}</TableHead>
                  <TableHead className="pr-3">{t("detail")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id} className="h-12">
                    <TableCell className="pl-3 whitespace-nowrap text-muted-foreground">
                      {formatDateTime(row.createdAt.toISOString(), locale)}
                    </TableCell>
                    <TableCell>
                      {row.actorName ? (
                        <>
                          <div className="font-medium">{row.actorName}</div>
                          <div className="text-xs text-muted-foreground">{row.actorEmail}</div>
                        </>
                      ) : (
                        t("cliActor")
                      )}
                    </TableCell>
                    <TableCell>{auditActionLabel(row.action)}</TableCell>
                    <TableCell>{auditTarget(row.targetType, row.detail)}</TableCell>
                    <TableCell className="pr-3">
                      {row.detail ? (
                        <span
                          className="block max-w-64 truncate font-mono text-xs text-muted-foreground"
                          title={JSON.stringify(row.detail)}
                        >
                          {JSON.stringify(row.detail)}
                        </span>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </main>
    </>
  );
}
