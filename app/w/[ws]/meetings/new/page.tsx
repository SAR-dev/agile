import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { MeetingCreateClient } from "@/components/meetings/meeting-create-client";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getUserTimeZone } from "@/lib/auth/user";
import { NotFoundError } from "@/lib/errors";
import { todayISO } from "@/lib/format/date";
import { getMeeting } from "@/lib/meetings/service";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { listPlaces } from "@/lib/places/service";
import * as projectService from "@/lib/projects/service";
import { listSpaces } from "@/lib/wiki/spaces";
import * as workspaceService from "@/lib/workspaces/service";

type Props = { params: Promise<{ ws: string }>; searchParams: Promise<{ project?: string | string[]; from?: string | string[] }> };

export const instant = false;

/** New meeting: the shared form on its own page; the agenda wiki page is created in the chosen space. `?project=KEY` preselects the tag, `?from=ID` prefills the follow-up of that meeting. */
export default async function NewMeetingPage({ params, searchParams }: Props) {
  const { ws } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const listHref = `/w/${workspace.slug}/meetings`;
  // Nothing to do here without edit rights: the list is the place for them.
  if (!can(ctx, "meeting:edit", { workspaceId: workspace.id })) redirect(listHref);

  const [nav, t] = await Promise.all([getTranslations("nav"), getTranslations("meetings")]);
  const [spaces, members, projects, timeZone, places] = await Promise.all([
    listSpaces(ctx, workspace.id),
    workspaceService.listMembers(ctx, ws),
    projectService.listForWorkspace(ctx, workspace.id),
    getUserTimeZone(ctx.userId),
    listPlaces(ctx, workspace.id),
  ]);
  const editableSpaces = spaces
    .filter((space) => space.access === "edit" || space.access === "admin")
    .map((space) => ({ key: space.key, name: space.name }));
  const from = z.uuid().safeParse(query.from);
  const source = from.success
    ? await getMeeting(ctx, workspace.id, from.data).catch((error: unknown) => {
        if (error instanceof NotFoundError) return null;
        throw error;
      })
    : null;
  // An archived or repeating meeting has no follow-up to create, and one that has a follow-up opens it.
  if (source?.series?.next) redirect(`${listHref}/${source.series.next.id}`);
  if (source?.archivedAt || source?.recurrence) redirect(`${listHref}/${source.id}`);
  const requested = Array.isArray(query.project) ? query.project[0] : query.project;
  const defaultProjectKey = projects.find((project) => project.key === requested)?.key ?? "";

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("meetings"), t("new")]} />
      <PageHeader title={t("new")} />
      <PageBody>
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
              defaultProjectKey={defaultProjectKey}
              projects={projects.map((project) => ({ key: project.key, name: project.name }))}
              today={todayISO(timeZone)}
              spaces={editableSpaces}
              members={members.filter((member) => !member.deactivatedAt).map((member) => ({ id: member.id, name: member.name }))}
              places={places}
              creatorId={ctx.userId}
              source={source ?? undefined}
            />
          </>
        )}
      </PageBody>
    </>
  );
}
