import { FileText, Star } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ActiveSprintMiniCard } from "@/components/home/active-sprint-mini-card";
import { HomeSectionCard } from "@/components/home/home-section-card";
import { type IssueListRow, RecentRows } from "@/components/home/recent-starred-rows";
import { NotificationItem } from "@/components/notifications/notification-item";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { UserAvatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { IssueKey, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Lozenge, StatusLozenge } from "@/components/ui/lozenge";
import { ResultCount } from "@/components/ui/result-count";
import { findUserById } from "@/lib/auth/user";
import { formatDate, formatDateTime } from "@/lib/format/date";
import { countIssues, listIssues } from "@/lib/issues/read-model";
import * as notificationService from "@/lib/notifications/service";
import { notificationVerbKey } from "@/lib/notifications/types";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { getWorkspaceFeed } from "@/lib/reports/dashboard";
import { listActiveForWorkspace } from "@/lib/sprints/queries";
import { formatIssueKey, parseIssueKey } from "@/lib/utils";
import { recentPages as loadRecentPages, starredSpaceIds as loadStarredSpaceIds } from "@/lib/wiki/read-model";
import { listSpaces } from "@/lib/wiki/spaces";
import * as workspaceService from "@/lib/workspaces/service";

const PRIORITY_ORDER: Record<Priority, number> = { highest: 0, high: 1, medium: 2, low: 3, lowest: 4 };

/** Event type → dashboard verb key; unknown events read as a generic event. */
const ACTIVITY_KEYS: Record<string, string> = {
  created: "actCreated",
  status_changed: "actStatusChanged",
  assigned: "actAssigned",
  field_changed: "actFieldChanged",
  sprint_changed: "actSprintChanged",
  label_added: "actLabelAdded",
  label_removed: "actLabelRemoved",
  link_added: "actLinkAdded",
  link_removed: "actLinkRemoved",
  comment_added: "actCommented",
  attachment_added: "actAttachmentAdded",
};

export const instant = false;

export default async function WorkspaceHomePage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [te, t, td, nav, locale] = await Promise.all([
    getTranslations("enums"),
    getTranslations("home"),
    getTranslations("dashboard"),
    getTranslations("nav"),
    getLocale(),
  ]);

  const [
    user,
    projectRows,
    issues,
    assignedRows,
    assignedTotal,
    watchedRows,
    watchedTotal,
    notifications,
    spaces,
    pages,
    starredProjectIds,
    starredSpaceIds,
    activeSprints,
    feed,
  ] = await Promise.all([
    findUserById(ctx.userId),
    projectService.listForWorkspace(ctx, workspace.id),
    listIssues(ctx, workspace.id),
    listIssues(ctx, workspace.id, undefined, { assigneeId: ctx.userId, openOnly: true, limit: 200 }),
    countIssues(ctx, workspace.id, undefined, { assigneeId: ctx.userId, openOnly: true }),
    listIssues(ctx, workspace.id, undefined, { watchingUserId: ctx.userId, openOnly: true, limit: 200 }),
    countIssues(ctx, workspace.id, undefined, { watchingUserId: ctx.userId, openOnly: true }),
    notificationService.listForWorkspace(ctx, workspace.id),
    listSpaces(ctx, workspace.id),
    loadRecentPages(ctx, workspace.id, 6),
    projectService.starredProjectIds(ctx, workspace.id),
    loadStarredSpaceIds(ctx, workspace.id),
    listActiveForWorkspace(ctx, workspace.id),
    getWorkspaceFeed(ctx, workspace.id),
  ]);

  const base = `/w/${workspace.slug}`;
  const activeProjects = projectRows.filter((project) => project.archivedAt === null);
  const visibleSpaces = spaces.filter((space) => space.access !== "none");
  const spaceNames = new Map(visibleSpaces.map((space) => [space.key, space.name] as const));
  const starredProjects = new Set(starredProjectIds);
  const starredSpaces = new Set(starredSpaceIds);

  // Server-side filter: the old in-memory filter only saw the 50 newest workspace issues.
  const assigned = [...assignedRows].sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
  const assignedGroups = activeProjects
    .map((project) => ({ project, issues: assigned.filter((issue) => issue.projectKey === project.key) }))
    .filter((group) => group.issues.length > 0);

  const mentions = notifications.filter((item) => item.kind === "mention" || item.kind === "reply").slice(0, 4);
  const watching = [...watchedRows].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 8);

  const recentIssues: IssueListRow[] = [...issues]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 4)
    .map((issue) => ({
      id: issue.id,
      projectKey: issue.projectKey,
      number: issue.number,
      title: issue.title,
      statusName: issue.statusName,
      category: issue.category,
      type: issue.type,
      meta: formatDate(issue.updatedAt, locale),
    }));
  const recentPages = pages.slice(0, 3);
  const wikiUpdates = pages.slice(0, 4);
  const starredProjectRows = activeProjects.filter((project) => starredProjects.has(project.id));
  const starredSpaceRows = visibleSpaces.filter((space) => starredSpaces.has(space.id));

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("home")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={t("forYou")} meta={t("welcomeBack", { name: user?.name.split(" ")[0] ?? user?.name ?? t("there") })} />

        {activeProjects.length === 0 ? (
          <EmptyState title={workspace.role === "owner" ? t("noProjectsOwner") : t("noProjectsMember")} />
        ) : null}

        <HomeSectionCard title={t("assignedToMe")} meta={t("openCount", { count: assignedTotal })}>
          {assigned.length === 0 ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">{t("nothingAssigned")}</p>
          ) : (
            <div className="flex flex-col gap-3">
              {assignedGroups.map(({ project, issues: groupIssues }) => (
                <div key={project.id}>
                  <p className="px-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    {project.name} · {project.key}
                  </p>
                  <div className="divide-y divide-border">
                    {groupIssues.map((issue) => {
                      const sprint = issue.sprintName;
                      return (
                        <Link
                          key={issue.id}
                          href={`${base}/issues/${formatIssueKey(issue.projectKey, issue.number)}`}
                          className="flex h-8 items-center gap-2 px-2 transition-colors hover:bg-accent/60"
                        >
                          <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
                          <IssueKey projectKey={issue.projectKey} number={issue.number} />
                          <span className="min-w-0 flex-1 truncate text-sm">{issue.title}</span>
                          <PriorityIcon priority={issue.priority} />
                          {sprint ? <Lozenge tone="neutral">{sprint}</Lozenge> : null}
                          <StatusLozenge category={issue.category} label={issue.statusName} />
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
          {assignedTotal > assignedRows.length ? <ResultCount shown={assignedRows.length} total={assignedTotal} /> : null}
        </HomeSectionCard>

        <HomeSectionCard title={t("watching")} meta={t("openCount", { count: watchedTotal })}>
          {watching.length === 0 ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">{t("nothingWatching")}</p>
          ) : (
            <div className="divide-y divide-border">
              {watching.map((issue) => (
                <Link
                  key={issue.id}
                  href={`${base}/issues/${formatIssueKey(issue.projectKey, issue.number)}`}
                  className="flex h-8 items-center gap-2 px-2 transition-colors hover:bg-accent/60"
                >
                  <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
                  <IssueKey projectKey={issue.projectKey} number={issue.number} />
                  <span className="min-w-0 flex-1 truncate text-sm">{issue.title}</span>
                  <PriorityIcon priority={issue.priority} />
                  {issue.sprintName ? <Lozenge tone="neutral">{issue.sprintName}</Lozenge> : null}
                  <StatusLozenge category={issue.category} label={issue.statusName} />
                </Link>
              ))}
            </div>
          )}
          {watchedTotal > watchedRows.length ? <ResultCount shown={watchedRows.length} total={watchedTotal} /> : null}
        </HomeSectionCard>

        <div className="grid gap-4 md:grid-cols-2">
          <HomeSectionCard title={t("mentionsAndReplies")} meta={t("recentCount", { count: mentions.length })}>
            {mentions.length === 0 ? (
              <EmptyState title={t("noMentions")} />
            ) : (
              <div className="divide-y divide-border">
                {mentions.map((notification) => {
                  const parsed = notification.issueKey ? parseIssueKey(notification.issueKey) : null;
                  if (!parsed) return null;
                  return (
                    <NotificationItem
                      key={notification.id}
                      id={notification.id}
                      actor={notification.actor}
                      action={te(notificationVerbKey(notification.type))}
                      projectKey={parsed.projectKey}
                      number={parsed.number}
                      issueTitle={notification.issueTitle ?? ""}
                      excerpt={notification.excerpt ?? undefined}
                      time={formatDate(notification.createdAt, locale)}
                      unread={!notification.read}
                    />
                  );
                })}
              </div>
            )}
          </HomeSectionCard>

          <HomeSectionCard title={t("activeSprints")} meta={t("inProgressCount", { count: activeSprints.length })}>
            {activeSprints.length === 0 ? (
              <EmptyState title={t("noActiveSprints")} />
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {activeSprints.map((sprint) => {
                  const project = projectRows.find((row) => row.id === sprint.projectId);
                  if (!project) return null;
                  return (
                    <Link key={sprint.id} href={`${base}/p/${project.key}/board`}>
                      <ActiveSprintMiniCard
                        name={sprint.name}
                        daysLeft={sprint.daysLeft ?? 0}
                        completed={sprint.pointsCompleted}
                        total={sprint.pointsCommitted}
                      />
                    </Link>
                  );
                })}
              </div>
            )}
          </HomeSectionCard>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <HomeSectionCard title={t("recentlyViewed")}>
            {recentIssues.length === 0 && recentPages.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">{t("nothingViewed")}</p>
            ) : (
              <div className="flex flex-col gap-2">
                <RecentRows items={recentIssues} />
                {recentPages.length > 0 ? (
                  <div className="divide-y divide-border border-t border-border">
                    {recentPages.map((page) => (
                      <Link
                        key={page.id}
                        href={`${base}/wiki/${page.spaceKey}/${page.id}`}
                        className="flex h-8 items-center gap-2 px-2 transition-colors hover:bg-accent/60"
                      >
                        <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate text-sm">{page.title}</span>
                        <span className="font-mono text-xs text-muted-foreground">{page.spaceKey}</span>
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </HomeSectionCard>

          <HomeSectionCard title={t("starred")} meta={t("projectsAndSpaces")}>
            {starredProjectRows.length === 0 && starredSpaceRows.length === 0 ? (
              <EmptyState title={t("noStarred")} />
            ) : (
              <div className="divide-y divide-border">
                {starredProjectRows.map((project) => (
                  <Link
                    key={project.id}
                    href={`${base}/p/${project.key}`}
                    className="flex h-8 items-center gap-2 px-2 transition-colors hover:bg-accent/60"
                  >
                    <Star className="size-4 shrink-0 fill-current text-primary" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-sm">{project.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">{project.key}</span>
                  </Link>
                ))}
                {starredSpaceRows.map((space) => (
                  <Link
                    key={space.id}
                    href={`${base}/wiki/${space.key}`}
                    className="flex h-8 items-center gap-2 px-2 transition-colors hover:bg-accent/60"
                  >
                    <Star className="size-4 shrink-0 fill-current text-primary" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-sm">{space.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">{space.key}</span>
                  </Link>
                ))}
              </div>
            )}
          </HomeSectionCard>

          <HomeSectionCard title={t("recentWikiUpdates")}>
            {wikiUpdates.length === 0 ? (
              <EmptyState title={t("noRecentWiki")} />
            ) : (
              <div className="divide-y divide-border">
                {wikiUpdates.map((page) => (
                  <Link
                    key={page.id}
                    href={`${base}/wiki/${page.spaceKey}/${page.id}`}
                    className="flex items-center gap-2 px-2 py-1.5 transition-colors hover:bg-accent/60"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{page.title}</p>
                      <p className="truncate text-xs text-muted-foreground">{spaceNames.get(page.spaceKey) ?? page.spaceName}</p>
                    </div>
                    <UserAvatar
                      name={page.editorName ?? t("unknown")}
                      id={page.editorId ?? ""}
                      src={page.editorAvatarUrl}
                      className="size-6"
                    />
                    <span className="shrink-0 text-xs text-muted-foreground">{formatDate(page.updatedAt, locale)}</span>
                  </Link>
                ))}
              </div>
            )}
          </HomeSectionCard>

          <HomeSectionCard title={td("activityTitle")}>
            {feed.recentActivity.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">{td("activityEmpty")}</p>
            ) : (
              <ul className="divide-y divide-border">
                {feed.recentActivity.map((activity) => {
                  const key = formatIssueKey(activity.projectKey, activity.number);
                  return (
                    <li key={activity.id} className="flex items-center gap-2 py-1.5 text-sm">
                      <UserAvatar
                        id={activity.actorId}
                        name={activity.actorName}
                        src={activity.actorAvatarUrl}
                        className="size-5 shrink-0"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium">{activity.actorName}</span>{" "}
                        {td((ACTIVITY_KEYS[activity.type] ?? "actEvent") as "actCreated")}{" "}
                        <Link href={`${base}/issues/${key}`} className="font-medium hover:text-primary hover:underline">
                          <IssueKey projectKey={activity.projectKey} number={activity.number} />
                        </Link>{" "}
                        <span className="text-muted-foreground">{activity.title}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(activity.createdAt, locale)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </HomeSectionCard>

          <HomeSectionCard title={td("savedTitle")}>
            {feed.savedViews.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">{td("savedEmpty")}</p>
            ) : (
              <div className="divide-y divide-border">
                {feed.savedViews.map((view) => {
                  const qs = new URLSearchParams(view.params).toString();
                  return (
                    <Link
                      key={view.id}
                      href={`${base}/p/${view.projectKey}/issues${qs ? `?${qs}` : ""}`}
                      className="flex h-8 items-center gap-2 px-2 transition-colors hover:bg-accent/60"
                    >
                      <span className="font-mono text-xs text-muted-foreground">{view.projectKey}</span>
                      <span className="min-w-0 flex-1 truncate text-sm">{view.label}</span>
                      {view.shared ? <span className="text-xs text-muted-foreground">({td("savedShared")})</span> : null}
                    </Link>
                  );
                })}
              </div>
            )}
          </HomeSectionCard>
        </div>
      </div>
    </>
  );
}
