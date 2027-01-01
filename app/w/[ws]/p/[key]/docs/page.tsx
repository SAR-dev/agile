import { Folder, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { HomeSectionCard } from "@/components/home/home-section-card";
import { PageBody } from "@/components/shell/page-header";
import { ProjectPageHeader } from "@/components/shell/project-page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate } from "@/lib/format/date";
import { isProjectLead } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { listProjectSpaceDetails, recentProjectDocs } from "@/lib/projects/docs";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";

type Props = { params: Promise<{ ws: string; key: string }> };

export const instant = false;

/** The wiki spaces linked to this project, plus their most recently updated pages. Linking itself stays in Project settings. */
export default async function ProjectDocsPage({ params }: Props) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const base = `/w/${workspace.slug}/p/${project.key}`;
  const canManage = isProjectLead(ctx, workspace.id, project.id);

  const [spaces, recent, t, nav, locale] = await Promise.all([
    listProjectSpaceDetails(ctx, workspace.id, project.id),
    recentProjectDocs(ctx, workspace.id, project.id, 8),
    getTranslations("projectDocs"),
    getTranslations("nav"),
    getLocale(),
  ]);

  const manage = canManage ? (
    <Button asChild variant="secondary" size="sm">
      <Link href={`${base}/settings`}>{t("manage")}</Link>
    </Button>
  ) : undefined;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("docs")]} />
      <ProjectPageHeader
        section="docs"
        nav={nav}
        workspaceSlug={ws}
        projectKey={project.key}
        meta={t("meta", { count: spaces.length })}
        actions={
          <>
            <Button asChild variant="secondary" size="sm">
              <Link href={`/w/${workspace.slug}/wiki`}>
                <LayoutGrid aria-hidden="true" className="size-4" />
                {nav("allSpaces")}
              </Link>
            </Button>
            {manage}
          </>
        }
      />
      <PageBody>
        {spaces.length === 0 ? (
          <EmptyState title={t("empty")} action={manage} />
        ) : (
          <>
            <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
              {spaces.map((space) => (
                <Link
                  key={space.id}
                  href={`/w/${workspace.slug}/wiki/${space.key}`}
                  className="flex flex-wrap items-center gap-3 p-3 transition-colors hover:bg-accent/60"
                >
                  <Folder aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate text-sm font-medium">{space.name}</span>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">{space.key}</span>
                    </span>
                    {space.description ? <span className="block truncate text-xs text-muted-foreground">{space.description}</span> : null}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{t("pages", { count: space.pageCount })}</span>
                  <span className="w-28 shrink-0 text-right text-xs text-muted-foreground">
                    {t("updated", { date: formatDate(space.updatedAt, locale) })}
                  </span>
                </Link>
              ))}
            </div>
            {recent.length > 0 ? (
              <HomeSectionCard title={t("recent")}>
                <div className="divide-y divide-border">
                  {recent.map((doc) => (
                    <Link
                      key={doc.id}
                      href={`/w/${workspace.slug}/wiki/${doc.spaceKey}/${doc.id}`}
                      className="flex h-8 items-center gap-2 px-2 transition-colors hover:bg-accent/60"
                    >
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">{doc.spaceKey}</span>
                      <span className="min-w-0 flex-1 truncate text-sm">{doc.title}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{formatDate(doc.updatedAt, locale)}</span>
                    </Link>
                  ))}
                </div>
              </HomeSectionCard>
            ) : null}
          </>
        )}
      </PageBody>
    </>
  );
}
