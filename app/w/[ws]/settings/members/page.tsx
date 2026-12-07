import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ReadOnlyNotice } from "@/components/system/info-box";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format/date";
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

  return (
    <>
      <ShellBreadcrumb items={["Settings", "Members"]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title="Members" meta={`${members.length} people`} />
        {!isOwner ? <ReadOnlyNotice /> : null}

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
    </>
  );
}
