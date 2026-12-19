import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { findUserById } from "@/lib/auth/user";
import { homeViewFromParam } from "@/lib/nav/views";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";
import { ActivityView, AssignedView, MentionsView, RecentView, SavedView, SprintsView, StarredView, WatchingView } from "./home/views";

export const instant = false;

/**
 * Workspace Home, one view at a time (section 7): the sidebar picks the view with
 * `?view=`, and only that view's data is loaded. Assigned to me is the default.
 */
export default async function WorkspaceHomePage({
  params,
  searchParams,
}: {
  params: Promise<{ ws: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { ws } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const view = homeViewFromParam(typeof query.view === "string" ? query.view : undefined);

  const [t, nav, locale, user, projectRows] = await Promise.all([
    getTranslations("home"),
    getTranslations("nav"),
    getLocale(),
    findUserById(ctx.userId),
    projectService.listForWorkspace(ctx, workspace.id),
  ]);
  const activeProjects = projectRows.filter((project) => project.archivedAt === null);
  const shared = {
    ctx,
    workspaceId: workspace.id,
    base: `/w/${workspace.slug}`,
    locale,
  };

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("home")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={t("forYou")} meta={t("welcomeBack", { name: user?.name.split(" ")[0] ?? user?.name ?? t("there") })} />

        {activeProjects.length === 0 ? (
          <EmptyState title={workspace.role === "owner" ? t("noProjectsOwner") : t("noProjectsMember")} />
        ) : null}

        {view === "assigned" ? <AssignedView {...shared} /> : null}
        {view === "watching" ? <WatchingView {...shared} /> : null}
        {view === "mentions" ? <MentionsView {...shared} /> : null}
        {view === "sprints" ? <SprintsView {...shared} /> : null}
        {view === "recent" ? <RecentView {...shared} /> : null}
        {view === "starred" ? <StarredView {...shared} /> : null}
        {view === "activity" ? <ActivityView {...shared} /> : null}
        {view === "saved" ? <SavedView {...shared} /> : null}
      </div>
    </>
  );
}
