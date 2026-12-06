import { and, eq, isNotNull, or } from "drizzle-orm";
import { Info } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { invites } from "@/db/schema/workspaces";
import { formatDate } from "@/lib/mock/api";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { InvitesClient } from "./invites-client";

const DAILY_LIMIT = 20;

export const instant = false;

export default async function InvitesSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const isOwner = workspace.role === "owner";

  const pending = isOwner ? await workspaceService.listInvites(ctx, ws) : [];
  const history = isOwner
    ? await db
        .select({
          id: invites.id,
          email: invites.email,
          role: invites.role,
          acceptedAt: invites.acceptedAt,
          revokedAt: invites.revokedAt,
          expiresAt: invites.expiresAt,
          createdAt: invites.createdAt,
          invitedBy: users.name,
        })
        .from(invites)
        .innerJoin(users, eq(invites.invitedBy, users.id))
        .where(and(eq(invites.workspaceId, workspace.id), or(isNotNull(invites.acceptedAt), isNotNull(invites.revokedAt))))
    : [];

  const pendingRows = pending.map((invite) => ({
    id: invite.id,
    email: invite.email,
    role: invite.role,
    invitedAt: `Expires ${formatDate(invite.expiresAt.toISOString())}`,
  }));
  const historyRows = history.map((invite) => ({
    id: invite.id,
    email: invite.email,
    role: invite.role,
    state: invite.acceptedAt ? ("accepted" as const) : ("revoked" as const),
    invitedBy: invite.invitedBy,
    sentAt: formatDate(invite.createdAt.toISOString()),
  }));

  const base = `/w/${workspace.slug}`;
  const sidebarItems = [
    { id: "general", label: "General", href: `${base}/settings` },
    { id: "members", label: "Members", href: `${base}/settings/members` },
    { id: "invites", label: "Invites", href: `${base}/settings/invites` },
    { id: "ai", label: "AI settings", href: `${base}/settings/ai` },
    { id: "usage", label: "AI usage", href: `${base}/settings/ai/usage` },
    { id: "storage", label: "Storage", href: `${base}/settings/storage` },
  ].map((item) => ({ ...item, active: item.id === "invites" }));

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.name.slice(0, 2).toUpperCase(), role: workspace.role }}
      section="settings"
      breadcrumb={["Settings", "Invites"]}
      sidebarItems={sidebarItems}
    >
      <div className="mx-auto flex max-w-4xl flex-col gap-5 p-5">
        <PageHeader title="Invites" meta={`${pendingRows.length} pending`} />
        {!isOwner ? <ReadOnlyBanner /> : null}

        <InvitesClient
          pending={pendingRows}
          history={historyRows}
          dailyUsed={pendingRows.length}
          dailyLimit={DAILY_LIMIT}
          demoLink={pending.length > 0 ? `/invite/${pending[0].id}` : "/login"}
          readOnly={!isOwner}
          slug={ws}
        />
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
