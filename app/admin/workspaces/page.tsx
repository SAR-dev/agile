import { and, count, eq, isNull, sql } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { issues } from "@/db/schema/issues";
import { projects } from "@/db/schema/projects";
import { memberships, workspaces } from "@/db/schema/workspaces";
import { requireAdminPage } from "../_guard";
import { AdminWorkspacesClient } from "./admin-workspaces-client";

export const instant = false;

export default async function AdminWorkspacesPage() {
  const ctx = await requireAdminPage();
  const [t, nav] = await Promise.all([getTranslations("admin"), getTranslations("nav")]);
  const rows = await db.select().from(workspaces).orderBy(workspaces.name);
  const [memberCounts, projectCounts, issueCounts, storage] = await Promise.all([
    db.select({ id: memberships.workspaceId, n: count() }).from(memberships).groupBy(memberships.workspaceId),
    db.select({ id: projects.workspaceId, n: count() }).from(projects).groupBy(projects.workspaceId),
    db
      .select({ id: projects.workspaceId, n: count() })
      .from(issues)
      .innerJoin(projects, eq(issues.projectId, projects.id))
      .where(isNull(issues.deletedAt))
      .groupBy(projects.workspaceId),
    db
      .select({ id: attachments.workspaceId, n: sql<number>`coalesce(sum(${attachments.sizeBytes}), 0)` })
      .from(attachments)
      .where(and(eq(attachments.status, "ready"), isNull(attachments.deletedAt)))
      .groupBy(attachments.workspaceId),
  ]);

  return (
    <>
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("workspaces")]} />
      <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("workspaces")} meta={t("workspacesTotal", { count: rows.length })} />
        <AdminWorkspacesClient
          workspaces={rows.map((workspace) => ({
            id: workspace.id,
            slug: workspace.slug,
            name: workspace.name,
            archived: Boolean(workspace.archivedAt),
            // Opening a workspace is tenant-plane: only possible with a membership.
            canOpen: ctx.memberships.has(workspace.id),
            quotaBytes: workspace.attachmentQuotaBytes,
            members: memberCounts.find((item) => item.id === workspace.id)?.n ?? 0,
            projects: projectCounts.find((item) => item.id === workspace.id)?.n ?? 0,
            issues: issueCounts.find((item) => item.id === workspace.id)?.n ?? 0,
            storageBytes: Number(storage.find((item) => item.id === workspace.id)?.n ?? 0),
          }))}
        />
      </main>
    </>
  );
}
