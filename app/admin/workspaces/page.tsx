import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { listAdminWorkspaces } from "@/lib/admin/service";
import { requireAdminPage } from "../_guard";
import { AdminWorkspacesClient } from "./admin-workspaces-client";

export const instant = false;

export default async function AdminWorkspacesPage() {
  const ctx = await requireAdminPage();
  const [t, nav] = await Promise.all([getTranslations("admin"), getTranslations("nav")]);
  const {
    workspaces: rows,
    owners,
    setupPending,
    memberCounts,
    projectCounts,
    ticketCounts,
    storageBytes,
  } = await listAdminWorkspaces(ctx);

  return (
    <>
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("workspaces")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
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
            owners: owners.get(workspace.id) ?? [],
            setupPending: setupPending.has(workspace.id),
            members: memberCounts.get(workspace.id) ?? 0,
            projects: projectCounts.get(workspace.id) ?? 0,
            tickets: ticketCounts.get(workspace.id) ?? 0,
            storageBytes: Number(storageBytes.get(workspace.id) ?? 0),
          }))}
        />
      </div>
    </>
  );
}
