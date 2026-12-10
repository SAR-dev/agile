import { and, eq, isNotNull, or } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ReadOnlyNotice } from "@/components/system/info-box";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { invites } from "@/db/schema/workspaces";
import { formatDate } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import { listInvites } from "@/lib/workspaces/invites";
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
  const [t, nav, locale] = await Promise.all([getTranslations("workspace"), getTranslations("nav"), getLocale()]);

  const pending = isOwner ? await listInvites(ctx, ws) : [];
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
    invitedAt: t("expiresOn", { date: formatDate(invite.expiresAt.toISOString(), locale) }),
  }));
  const historyRows = history.map((invite) => ({
    id: invite.id,
    email: invite.email,
    role: invite.role,
    state: invite.acceptedAt ? ("accepted" as const) : ("revoked" as const),
    invitedBy: invite.invitedBy,
    sentAt: formatDate(invite.createdAt.toISOString(), locale),
  }));

  return (
    <>
      <ShellBreadcrumb items={[nav("settings"), nav("invites")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("invites")} meta={t("pendingCount", { count: pendingRows.length })} />
        {!isOwner ? <ReadOnlyNotice /> : null}

        <InvitesClient
          pending={pendingRows}
          history={historyRows}
          dailyUsed={pendingRows.length}
          dailyLimit={DAILY_LIMIT}
          readOnly={!isOwner}
          slug={ws}
        />
      </div>
    </>
  );
}
