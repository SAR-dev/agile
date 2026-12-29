import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ReadOnlyNotice } from "@/components/system/info-box";
import { formatDate } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import { now } from "@/lib/time";
import { listInviteHistory, listInvites } from "@/lib/workspaces/invites";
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
  const history = isOwner ? await listInviteHistory(ctx, workspace.id) : [];

  const stamp = now().getTime();
  const pendingRows = pending.map((invite) => ({
    // An expired invite cannot be resent, only replaced by a new one.
    expired: invite.expiresAt.getTime() <= stamp,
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
      <ShellBreadcrumb items={[workspace.name, nav("settings"), nav("invites")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("invites")} meta={t("pendingCount", { count: pendingRows.length })} />
        {!isOwner ? <ReadOnlyNotice reasonKey="readOnlyReasonInvites" /> : null}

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
