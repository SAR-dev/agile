import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ReadOnlyNotice } from "@/components/system/info-box";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { WorkspaceSettingsForm } from "./workspace-settings-form";

export const instant = false;

export default async function GeneralSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());

  return (
    <>
      <ShellBreadcrumb items={["Settings", "General"]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title="General" meta={workspace.name} />
        {workspace.role === "member" ? <ReadOnlyNotice /> : null}

        <section className="rounded-lg border border-border bg-card p-4">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-lg bg-primary text-base font-semibold text-primary-foreground">
              {workspace.name.slice(0, 2).toUpperCase()}
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold">Workspace icon</span>
              <span className="text-xs text-muted-foreground">Shown in the workspace switcher and on invites.</span>
            </span>
          </div>
          <WorkspaceSettingsForm slug={workspace.slug} name={workspace.name} readOnly={workspace.role !== "owner"} />
        </section>

        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="mb-1 text-base font-semibold">Workspace lifecycle</h2>
          <p className="text-sm text-muted-foreground">
            Workspaces are created and deleted by the server admin. Ask an admin to rename, move or remove this workspace.
          </p>
        </section>
      </div>
    </>
  );
}
