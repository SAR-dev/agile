import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { findUserById } from "@/lib/auth/user";
import { getCtx } from "@/lib/permissions/ctx";
import * as preferencesService from "@/lib/preferences/service";
import * as workspaceService from "@/lib/workspaces/service";
import { ProfileForm } from "./profile-form";

export const instant = false;

export default async function ProfilePage() {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");

  const user = await findUserById(ctx.userId);
  if (!user) notFound();

  const preferences = await preferencesService.listPreferences(ctx);
  const rows = await workspaceService.listForUser(ctx);
  const ownerCounts = await workspaceService.ownerCounts(
    ctx,
    rows.map((row) => row.id),
  );
  const workspaces = rows.map((row) => ({
    id: row.id,
    name: row.name,
    initials: row.name.slice(0, 2).toUpperCase(),
    role: row.role,
  }));

  return (
    <>
      <ShellBreadcrumb items={["Account", "Profile"]} />
      <div className="flex flex-col gap-5 p-5">
        <PageHeader title="Profile" meta="Your account details" />
        <ProfileForm
          user={{ id: user.id, name: user.name, email: user.email }}
          workspaces={workspaces}
          ownerCounts={ownerCounts}
          initialTimezone={preferences.timezone}
        />
      </div>
    </>
  );
}
