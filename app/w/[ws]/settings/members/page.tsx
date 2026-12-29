import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ReadOnlyNotice } from "@/components/system/info-box";
import { formatDate } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { MembersClient, ReadOnlyMembers } from "./members-client";

export const instant = false;

export default async function MembersSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, nav, locale] = await Promise.all([getTranslations("workspace"), getTranslations("nav"), getLocale()]);
  const members = await workspaceService.listMembers(ctx, ws);

  const owners = members.filter((member) => member.role === "owner");
  const lastOwnerId = owners.length === 1 ? owners[0].id : null;
  const rows = members.map((member) => ({
    id: member.id,
    name: member.name,
    email: member.email,
    avatarUrl: member.avatarUrl ?? null,
    role: member.role,
  }));
  const isOwner = workspace.role === "owner";

  const base = `/w/${workspace.slug}`;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("settings"), nav("members")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("members")} meta={t("peopleCount", { count: members.length })} />
        {!isOwner ? <ReadOnlyNotice reasonKey="readOnlyReasonMembers" /> : null}

        {isOwner ? (
          <MembersClient members={rows} lastOwnerId={lastOwnerId} invitesHref={`${base}/settings/invites`} slug={ws} />
        ) : (
          <ReadOnlyMembers
            members={members.map((member) => ({
              id: member.id,
              name: member.name,
              email: member.email,
              role: member.role,
              joined: member.joinedAt ? formatDate(member.joinedAt.toISOString(), locale) : "—",
            }))}
          />
        )}

        <p className="text-xs text-muted-foreground">{t("memberNote")}</p>
      </div>
    </>
  );
}
