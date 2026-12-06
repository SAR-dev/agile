import { FileText, Star } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ActiveSprintMiniCard } from "@/components/home/active-sprint-mini-card";
import { HomeSectionCard } from "@/components/home/home-section-card";
import { type IssueListRow, RecentRows } from "@/components/home/recent-starred-rows";
import { NotificationItem } from "@/components/notifications/notification-item";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { UserAvatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { IssueKey, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Lozenge, StatusLozenge } from "@/components/ui/lozenge";
import { formatDate, type Issue, mockApi, parseIssueKey } from "@/lib/mock/api";
import { getCtx } from "@/lib/permissions/ctx";
import { formatIssueKey } from "@/lib/utils";
import * as workspaceService from "@/lib/workspaces/service";
import { HomeActions } from "./home-actions-client";

const PRIORITY_ORDER: Record<Issue["priority"], number> = { highest: 0, high: 1, medium: 2, low: 3, lowest: 4 };

export const instant = false;

export default async function WorkspaceHomePage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const realWorkspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  // Issue/wiki sections are still on the mock API until phases 3-7 replace them.
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();

  const [user, projects, issues, notifications, spaces, pages] = await Promise.all([
    mockApi.currentUser(),
    mockApi.projects(workspace.id),
    mockApi.issues(workspace.id),
    mockApi.notifications(workspace.id),
    mockApi.spaces(workspace.id),
    mockApi.pages(workspace.id),
  ]);

  const base = `/w/${workspace.slug}`;
  const activeProjects = projects.filter((project) => !project.archived);
  const sprintNames = new Map(projects.flatMap((project) => project.sprints.map((sprint) => [sprint.id, sprint.name] as const)));
  const spaceNames = new Map(spaces.map((space) => [space.key, space.name] as const));

  const assigned = issues
    .filter((issue) => issue.status !== "done" && issue.assignee?.id === user.id)
    .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
  const assignedGroups = projects
    .map((project) => ({ project, issues: assigned.filter((issue) => issue.projectKey === project.key) }))
    .filter((group) => group.issues.length > 0);

  const mentions = notifications.filter((notification) => notification.kind === "mention" || notification.kind === "reply").slice(0, 4);

  const recentIssues: IssueListRow[] = [...issues]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 4)
    .map((issue) => ({
      id: issue.id,
      projectKey: issue.projectKey,
      number: issue.number,
      title: issue.title,
      status: issue.status,
      type: issue.type,
      meta: formatDate(issue.updatedAt),
    }));
  const recentPages = [...pages].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 3);
  const wikiUpdates = [...pages].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4);
  const starredProjects = activeProjects.filter((project) => project.starred);
  const starredSpaces = spaces.filter((space) => space.starred);

  return (
    <AppFrame
      workspace={{
        slug: realWorkspace.slug,
        name: realWorkspace.name,
        initials: realWorkspace.name.slice(0, 2).toUpperCase(),
        role: realWorkspace.role,
      }}
      section="home"
      breadcrumb={[workspace.name, "Home"]}
    >
      <main className="flex flex-col gap-4 p-5">
        <PageHeader title="For you" meta={`Welcome back, ${user.name.split(" ")[0] ?? user.name}`} actions={<HomeActions />} />

        {activeProjects.length === 0 ? (
          <EmptyState
            title={
              realWorkspace.role === "owner"
                ? "No projects yet. Create your first project to get started."
                : "No projects yet. Ask an owner to create a project."
            }
          />
        ) : null}

        <HomeSectionCard title="Assigned to me" meta={`${assigned.length} open`}>
          {assigned.length === 0 ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">Nothing assigned to you right now.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {assignedGroups.map(({ project, issues: groupIssues }) => (
                <div key={project.id}>
                  <p className="px-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    {project.name} · {project.key}
                  </p>
                  <div className="divide-y divide-border">
                    {groupIssues.map((issue) => {
                      const sprint = issue.sprintId ? sprintNames.get(issue.sprintId) : undefined;
                      return (
                        <Link
                          key={issue.id}
                          href={`${base}/issues/${formatIssueKey(issue.projectKey, issue.number)}`}
                          className="flex h-8 items-center gap-2 px-2 transition-colors hover:bg-accent/60"
                        >
                          <TypeDot type={issue.type} />
                          <IssueKey projectKey={issue.projectKey} number={issue.number} />
                          <span className="min-w-0 flex-1 truncate text-sm">{issue.title}</span>
                          <PriorityIcon priority={issue.priority} />
                          {sprint ? <Lozenge tone="neutral">{sprint}</Lozenge> : null}
                          <StatusLozenge status={issue.status} />
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </HomeSectionCard>

        <div className="grid gap-4 md:grid-cols-2">
          <HomeSectionCard title="Mentions and replies" meta={`${mentions.length} recent`}>
            {mentions.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">No mentions or replies need a response.</p>
            ) : (
              <div className="divide-y divide-border">
                {mentions.map((notification) => {
                  const parsed = parseIssueKey(notification.target);
                  if (!parsed) return null;
                  return (
                    <NotificationItem
                      key={notification.id}
                      id={notification.id}
                      actor={notification.actor}
                      action={notification.sentence}
                      projectKey={parsed.projectKey}
                      number={parsed.number}
                      issueTitle={notification.targetTitle}
                      excerpt={notification.excerpt}
                      time={formatDate(notification.createdAt)}
                      unread={!notification.read}
                    />
                  );
                })}
              </div>
            )}
          </HomeSectionCard>

          <HomeSectionCard
            title="Active sprints"
            meta={`${activeProjects.filter((p) => p.sprints.some((s) => s.state === "active")).length} in progress`}
          >
            {activeProjects.every((project) => project.sprints.every((sprint) => sprint.state !== "active")) ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">No active sprints right now.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {activeProjects.map((project) => {
                  const sprint = project.sprints.find((item) => item.state === "active");
                  if (!sprint) return null;
                  return (
                    <Link key={project.id} href={`${base}/p/${project.key}/board`}>
                      <ActiveSprintMiniCard
                        name={sprint.name}
                        daysLeft={sprint.daysLeft}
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
          <HomeSectionCard title="Recently viewed">
            {recentIssues.length === 0 && recentPages.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">Nothing viewed yet.</p>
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

          <HomeSectionCard title="Starred" meta="Projects and spaces">
            {starredProjects.length === 0 && starredSpaces.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">No starred projects or spaces yet.</p>
            ) : (
              <div className="divide-y divide-border">
                {starredProjects.map((project) => (
                  <Link
                    key={project.id}
                    href={`${base}/p/${project.key}/board`}
                    className="flex h-8 items-center gap-2 px-2 transition-colors hover:bg-accent/60"
                  >
                    <Star className="size-4 shrink-0 fill-current text-primary" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-sm">{project.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">{project.key}</span>
                  </Link>
                ))}
                {starredSpaces.map((space) => (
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

          <HomeSectionCard title="Recent wiki updates">
            {wikiUpdates.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">No wiki pages updated recently.</p>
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
                      <p className="truncate text-xs text-muted-foreground">
                        {spaceNames.get(page.spaceKey) ?? page.spaceKey} · {page.path}
                      </p>
                    </div>
                    <UserAvatar name={page.lastEditor.name} id={page.lastEditor.id} className="size-6" />
                    <span className="shrink-0 text-xs text-muted-foreground">{formatDate(page.updatedAt)}</span>
                  </Link>
                ))}
              </div>
            )}
          </HomeSectionCard>
        </div>
      </main>
    </AppFrame>
  );
}
