import { getTranslations } from "next-intl/server";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { listAdminUsers } from "@/lib/admin/service";
import { requireAdminPage } from "../_guard";
import { AdminUsersClient } from "./admin-users-client";

export const instant = false;

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const ctx = await requireAdminPage();
  const [t, nav] = await Promise.all([getTranslations("admin"), getTranslations("nav")]);
  const { q = "" } = await searchParams;
  const needle = q.trim().toLowerCase();

  const { users: rows, workspaceCounts } = await listAdminUsers(ctx);
  const visible = rows.filter((row) => !needle || row.name.toLowerCase().includes(needle) || row.email.toLowerCase().includes(needle));

  return (
    <>
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("users")]} />
      <PageHeader
        title={nav("users")}
        meta={needle ? t("accountsMatch", { visible: visible.length, total: rows.length }) : t("accounts", { count: rows.length })}
      />
      <PageBody>
        <AdminUsersClient
          query={q}
          currentUserId={ctx.userId}
          users={visible.map((row) => ({
            id: row.id,
            name: row.name,
            email: row.email,
            avatarUrl: row.avatarUrl,
            systemRole: row.systemRole,
            totpEnabled: row.totpEnabled,
            jobTitle: row.jobTitle,
            deactivated: Boolean(row.deactivatedAt),
            workspaces: workspaceCounts.get(row.id) ?? 0,
          }))}
        />
      </PageBody>
    </>
  );
}
