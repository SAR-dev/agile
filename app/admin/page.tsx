import { Activity, Building2, ChevronRight, CircleCheck, HardDrive, TriangleAlert, Users } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { Lozenge } from "@/components/ui/lozenge";
import { StatTile } from "@/components/ui/stat-tile";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getActivitySummary, getStaleApiTokens } from "@/lib/admin/activity";
import { getSystemHealth } from "@/lib/admin/health";
import { getAdminOverview } from "@/lib/admin/service";
import { formatBytes } from "@/lib/format/bytes";
import { formatDateTime } from "@/lib/format/date";
import { requireAdminPage } from "./_guard";
import { auditActionLabel, auditTarget } from "./audit-labels";

/** Read-only overview for system admins. Role changes stay CLI-only. */
export const instant = false;

const TILE_LINK = "rounded-lg [&>div]:h-full [&>div]:hover:border-border-strong";

export default async function AdminPage() {
  const ctx = await requireAdminPage();
  const [t, nav, locale] = await Promise.all([getTranslations("admin"), getTranslations("nav"), getLocale()]);
  const [overview, health, activity, staleTokens] = await Promise.all([
    getAdminOverview(ctx),
    getSystemHealth(),
    getActivitySummary(ctx),
    getStaleApiTokens(ctx),
  ]);
  const { userTotal, adminTotal, deactivatedTotal, workspaceTotal, archivedTotal, audit } = overview;

  const databaseUp = health.database === "ok";
  const failedJobs = health.jobs.filter((job) => job.state === "failed").reduce((sum, job) => sum + job.count, 0);

  const tickets = [
    !databaseUp && { key: "database", urgent: true, text: t("attentionDatabase"), href: "/admin/health" },
    !health.storageReachable && { key: "storage", urgent: true, text: t("attentionStorage"), href: "/admin/health" },
    health.jobsError !== null && { key: "queue", urgent: true, text: t("jobsUnavailable"), href: "/admin/health" },
    failedJobs > 0 && { key: "jobs", urgent: true, text: t("attentionFailedJobs", { count: failedJobs }), href: "/admin/health" },
    staleTokens.count > 0 && {
      key: "tokens",
      urgent: false,
      text: t("attentionStaleTokens", { count: staleTokens.count }),
      href: "/admin/activity#tokens-heading",
    },
    activity.dormantCount > 0 && {
      key: "dormant",
      urgent: false,
      text: t("attentionDormant", { count: activity.dormantCount }),
      href: "/admin/activity#dormant-heading",
    },
  ].filter((item) => item !== false);

  const services = [
    { key: "database", label: t("database"), up: databaseUp, text: databaseUp ? t("operational") : t("down") },
    {
      key: "storage",
      label: t("objectStorage"),
      up: health.storageReachable,
      text: health.storageReachable ? t("reachable") : t("unreachable"),
    },
  ];

  return (
    <>
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("overview")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("systemAdmin")} meta={t("promoteNote")} />

        <section aria-labelledby="attention-heading" className="flex flex-col gap-2">
          <h2 id="attention-heading" className="text-lg font-semibold">
            {t("attentionTitle")}
          </h2>
          {tickets.length === 0 ? (
            <p className="flex items-center gap-2 rounded-lg border border-border bg-card p-3">
              <CircleCheck aria-hidden="true" className="size-4 text-primary" />
              {t("attentionNone")}
            </p>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
              {tickets.map((item) => (
                <li key={item.key}>
                  <Link href={item.href} className="flex min-h-10 items-center gap-2 px-3 py-2 hover:bg-accent/60">
                    <TriangleAlert
                      aria-hidden="true"
                      className={item.urgent ? "size-4 shrink-0 text-destructive" : "size-4 shrink-0 text-priority-medium"}
                    />
                    <span className="min-w-0 flex-1">{item.text}</span>
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link href="/admin/users" className={TILE_LINK}>
            <StatTile
              label={nav("users")}
              icon={<Users />}
              value={userTotal}
              hint={t("usersHint", { admins: adminTotal, deactivated: deactivatedTotal })}
            />
          </Link>
          <Link href="/admin/workspaces" className={TILE_LINK}>
            <StatTile
              label={nav("workspaces")}
              icon={<Building2 />}
              value={workspaceTotal}
              hint={t("archivedHint", { count: archivedTotal })}
            />
          </Link>
          <Link href="/admin/activity" className={TILE_LINK}>
            <StatTile
              label={t("activeUsers30d")}
              icon={<Activity />}
              value={activity.activeUsers30d}
              hint={t("activeUsersHint", { d1: activity.activeUsers1d, d7: activity.activeUsers7d })}
            />
          </Link>
          <Link href="/admin/health" className={TILE_LINK}>
            <StatTile label={t("attachments")} icon={<HardDrive />} value={formatBytes(health.storageBytes)} hint={t("readyFilesOnly")} />
          </Link>
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
          <section aria-labelledby="audit-heading" className="flex min-w-0 flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="audit-heading" className="text-lg font-semibold">
                {t("recentActivity")}
              </h2>
              <Link href="/admin/audit" className="text-xs text-primary hover:underline">
                {t("viewAuditLog")}
              </Link>
            </div>
            {audit.length === 0 ? (
              <EmptyState title={t("noAudit")} />
            ) : (
              <div className="rounded-lg border border-border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-3">{t("action")}</TableHead>
                      <TableHead>{t("target")}</TableHead>
                      <TableHead className="max-sm:hidden">{t("by")}</TableHead>
                      <TableHead className="pr-3 text-right">{t("when")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {audit.map((entry) => (
                      <TableRow key={entry.id}>
                        <TableCell className="pl-3 font-medium">{auditActionLabel(entry.action)}</TableCell>
                        <TableCell className="max-w-56 truncate text-muted-foreground">
                          {auditTarget(entry.targetType, entry.detail)}
                        </TableCell>
                        <TableCell className="text-muted-foreground max-sm:hidden">{entry.actorName ?? t("cliActor")}</TableCell>
                        <TableCell className="pr-3 text-right text-xs text-muted-foreground">
                          {formatDateTime(entry.createdAt.toISOString(), locale)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>

          <section aria-labelledby="services-heading" className="flex flex-col gap-2">
            <h2 id="services-heading" className="text-lg font-semibold">
              {t("services")}
            </h2>
            <ul className="divide-y divide-border rounded-lg border border-border bg-card">
              {services.map((service) => (
                <li key={service.key} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span>{service.label}</span>
                  <Lozenge tone={service.up ? "done" : "danger"}>{service.text}</Lozenge>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
