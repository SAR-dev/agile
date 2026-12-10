import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { isSystemAdmin } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { WorkspacesPanel } from "./workspaces-panel";

export const instant = false;

export default async function AccountWorkspacesPage() {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");

  const [t, nav] = await Promise.all([getTranslations("account"), getTranslations("nav")]);
  const rows = await workspaceService.listForUser(ctx);
  const ownerCounts = await workspaceService.ownerCounts(
    ctx,
    rows.map((row) => row.id),
  );
  const workspaces = rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    initials: row.name.slice(0, 2).toUpperCase(),
    role: row.role,
    lastOwner: row.role === "owner" && (ownerCounts[row.id] ?? 0) <= 1,
  }));

  return (
    <>
      <ShellBreadcrumb items={[nav("account"), nav("workspaces")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("workspaces")} meta={t("workspaceCount", { count: workspaces.length })} />
        {/* A system admin sees every workspace without being a member, so there is nothing to leave. */}
        <WorkspacesPanel workspaces={workspaces} canLeave={!isSystemAdmin(ctx)} />
      </div>
    </>
  );
}
