import { Info } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/mock/api";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { MembersClient } from "./members-client";

export const instant = false;

export default async function MembersSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const members = await workspaceService.listMembers(ctx, ws);

  const owners = members.filter((member) => member.role === "owner");
  const lastOwnerId = owners.length === 1 ? owners[0].id : null;
  const rows = members.map((member) => ({
    id: member.id,
    name: member.name,
    email: member.email,
    role: member.role,
  }));
  const isOwner = workspace.role === "owner";

  const base = `/w/${workspace.slug}`;
  const sidebarItems = [
    { id: "general", label: "General", href: `${base}/settings` },
    { id: "members", label: "Members", href: `${base}/settings/members` },
    { id: "invites", label: "Invites", href: `${base}/settings/invites` },
    { id: "ai", label: "AI settings", href: `${base}/settings/ai` },
    { id: "usage", label: "AI usage", href: `${base}/settings/ai/usage` },
    { id: "storage", label: "Storage", href: `${base}/settings/storage` },
  ].map((item) => ({ ...item, active: item.id === "members" }));

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.name.slice(0, 2).toUpperCase(), role: workspace.role }}
      section="settings"
      breadcrumb={["Settings", "Members"]}
      sidebarItems={sidebarItems}
    >
      <div className="mx-auto flex max-w-4xl flex-col gap-5 p-5">
        <PageHeader title="Members" meta={`${members.length} people`} />
        {!isOwner ? <ReadOnlyBanner /> : null}

        {isOwner ? (
          <MembersClient members={rows} lastOwnerId={lastOwnerId} invitesHref={`${base}/settings/invites`} slug={ws} />
        ) : (
          <div className="rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>MEMBER</TableHead>
                  <TableHead>ROLE</TableHead>
                  <TableHead>JOINED</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((member) => (
                  <TableRow key={member.id}>
                    <TableCell>
                      <span className="flex flex-col">
                        <span className="font-medium">{member.name}</span>
                        <span className="text-xs text-muted-foreground">{member.email}</span>
                      </span>
                    </TableCell>
                    <TableCell className="capitalize text-muted-foreground">{member.role}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {member.joinedAt ? formatDate(member.joinedAt.toISOString()) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <p className="text-xs text-muted-foreground">
          Removing a member also ends their active sessions for this workspace. The last owner cannot be removed or demoted.
        </p>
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
