import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MeetingCreateClient } from "@/components/meetings/meeting-create-client";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getUserTimeZone } from "@/lib/auth/user";
import { todayISO } from "@/lib/format/date";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { listSpaces } from "@/lib/wiki/spaces";
import * as workspaceService from "@/lib/workspaces/service";

type Props = { params: Promise<{ ws: string; key: string }> };

export const instant = false;

/** New meeting: the shared form on its own page; the agenda wiki page is created in the chosen space. */
export default async function NewMeetingPage({ params }: Props) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const listHref = `/w/${workspace.slug}/p/${project.key}/meetings`;
  // Viewers have nothing to do here: the list is the place for them.
  if (!can(ctx, "issue:create", { workspaceId: workspace.id, projectId: project.id })) redirect(listHref);

  const [nav, t] = await Promise.all([getTranslations("nav"), getTranslations("meetings")]);
  const [spaces, members, timeZone] = await Promise.all([
    listSpaces(ctx, workspace.id),
    workspaceService.listMembers(ctx, ws),
    getUserTimeZone(ctx.userId),
  ]);
  const editableSpaces = spaces
    .filter((space) => space.access === "edit" || space.access === "admin")
    .map((space) => ({ key: space.key, name: space.name }));

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("meetings"), t("new")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={t("new")} meta={project.key} />
        {editableSpaces.length === 0 ? (
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm text-muted-foreground">{t("noEditableSpace")}</p>
            <Link href={listHref} className="text-sm text-primary-strong underline">
              {nav("meetings")}
            </Link>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t("createHint")}</p>
            <MeetingCreateClient
              ws={workspace.slug}
              workspaceId={workspace.id}
              projectKey={project.key}
              today={todayISO(timeZone)}
              spaces={editableSpaces}
              members={members.filter((member) => !member.deactivatedAt).map((member) => ({ id: member.id, name: member.name }))}
            />
          </>
        )}
      </div>
    </>
  );
}
