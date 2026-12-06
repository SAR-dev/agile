import { Info } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

export default async function GeneralSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());

  const base = `/w/${workspace.slug}`;
  const sidebarItems = [
    { id: "general", label: "General", href: `${base}/settings` },
    { id: "members", label: "Members", href: `${base}/settings/members` },
    { id: "invites", label: "Invites", href: `${base}/settings/invites` },
    { id: "ai", label: "AI settings", href: `${base}/settings/ai` },
    { id: "usage", label: "AI usage", href: `${base}/settings/ai/usage` },
    { id: "storage", label: "Storage", href: `${base}/settings/storage` },
  ].map((item) => ({ ...item, active: item.id === "general" }));

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.name.slice(0, 2).toUpperCase(), role: workspace.role }}
      section="settings"
      breadcrumb={["Settings", "General"]}
      sidebarItems={sidebarItems}
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-5 p-5">
        <PageHeader title="General" meta={workspace.name} />
        {workspace.role === "member" ? <ReadOnlyBanner /> : null}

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
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="workspace-name">Workspace name</Label>
              <Input id="workspace-name" value={workspace.name} readOnly />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="workspace-slug">Slug</Label>
              <Input id="workspace-slug" value={workspace.slug} readOnly />
            </div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Details come from the workspace record. There is nothing to save on this page.
          </p>
        </section>

        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="mb-1 text-base font-semibold">Workspace lifecycle</h2>
          <p className="text-sm text-muted-foreground">
            Workspaces are created and deleted by the server admin. Ask an admin to rename, move or remove this workspace.
          </p>
        </section>
      </div>
    </AppFrame>
  );
}

function ReadOnlyBanner() {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-border bg-muted p-3 text-sm text-muted-foreground" role="status">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>Only owners can change workspace settings. You can read everything here, but nothing can be saved.</span>
    </div>
  );
}
