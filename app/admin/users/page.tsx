import { count } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { memberships } from "@/db/schema/workspaces";
import { requireAdminPage } from "../_guard";
import { AdminUsersClient } from "./admin-users-client";

export const instant = false;

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const ctx = await requireAdminPage();
  const [t, nav] = await Promise.all([getTranslations("admin"), getTranslations("nav")]);
  const { q = "" } = await searchParams;
  const needle = q.trim().toLowerCase();

  const [rows, membershipCounts] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        systemRole: users.systemRole,
        deactivatedAt: users.deactivatedAt,
        totpEnabled: users.totpEnabled,
      })
      .from(users)
      .orderBy(users.name),
    db.select({ userId: memberships.userId, n: count() }).from(memberships).groupBy(memberships.userId),
  ]);

  const visible = rows.filter((row) => !needle || row.name.toLowerCase().includes(needle) || row.email.toLowerCase().includes(needle));
  const workspaceCounts = new Map(membershipCounts.map((item) => [item.userId, item.n]));

  return (
    <>
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("users")]} />
      <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader
          title={nav("users")}
          meta={needle ? t("accountsMatch", { visible: visible.length, total: rows.length }) : t("accounts", { count: rows.length })}
        />
        <AdminUsersClient
          query={q}
          currentUserId={ctx.userId}
          users={visible.map((row) => ({
            id: row.id,
            name: row.name,
            email: row.email,
            systemRole: row.systemRole,
            totpEnabled: row.totpEnabled,
            deactivated: Boolean(row.deactivatedAt),
            workspaces: workspaceCounts.get(row.id) ?? 0,
          }))}
        />
      </main>
    </>
  );
}
