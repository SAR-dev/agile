import { CalendarDays, Rocket } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { HomeSectionCard } from "@/components/home/home-section-card";
import { PersonLink } from "@/components/people/person-link";
import { PageBody } from "@/components/shell/page-header";
import { ProjectPageHeader } from "@/components/shell/project-page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Lozenge, StatusLozenge } from "@/components/ui/lozenge";
import { Progress } from "@/components/ui/progress";
import { StatTile } from "@/components/ui/stat-tile";
import { PriorityIcon, TicketKey, TypeDot } from "@/components/ui/ticket-meta";
import { formatDate } from "@/lib/format/date";
import { listMeetings } from "@/lib/meetings/service";
import { getCtx } from "@/lib/permissions/ctx";
import { getProjectLanding } from "@/lib/preferences/service";
import { recentProjectDocs } from "@/lib/projects/docs";
import { listReleases, releaseTicketCounts } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import { recentProjectActivity } from "@/lib/reports/dashboard";
import { getRecentVelocityAverage } from "@/lib/reports/velocity";
import { sprintBurndown } from "@/lib/sprints/burndown";
import { getActiveSprint } from "@/lib/sprints/queries";
import { countTickets, listTickets } from "@/lib/tickets/read-model";
import { formatTicketKey } from "@/lib/utils";
import * as workspaceService from "@/lib/workspaces/service";
import { SprintCard } from "./overview/sprint-card";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<{ view?: string | string[] }>;
};

const PRIORITY_ORDER = { highest: 0, high: 1, medium: 2, low: 3, lowest: 4 } as const;

/** Event type → one short verb; unknown events read as "updated". */
const ACTIVITY_KEYS: Record<string, string> = {
  created: "activityCreated",
  status_changed: "activityStatus",
  assigned: "activityAssigned",
  comment_added: "activityComment",
  sprint_changed: "activitySprint",
};

const RELEASE_TONES = { planned: "neutral", active: "progress", released: "done", archived: "neutral" } as const;

export const instant = false;

/**
 * Project Overview: the project's home. Answers "what now" (my work, attention),
 * "are we on track" (active sprint burndown, velocity) and "what ships next"
 * (next release) in one screen, before a user has to pick a board or backlog.
 */
export default async function ProjectOverviewPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  // D2: board-first users keep their habit; every bare link to /p/KEY honors this
  // preference. The sidebar's Overview item carries `view=overview` so it always
  // opens the overview instead of bouncing to the board.
  const { view } = await searchParams;
  if (view !== "overview" && (await getProjectLanding(ctx)) === "board") redirect(`/w/${workspace.slug}/p/${project.key}/board`);

  const base = `/w/${workspace.slug}/p/${project.key}`;
  const today = new Date().toISOString().slice(0, 10);
  const [t, te, nav, locale] = await Promise.all([
    getTranslations("overview"),
    getTranslations("enums"),
    getTranslations("nav"),
    getLocale(),
  ]);

  const [sprint, myTickets, triageCount, blockedCount, unassignedCount, releases, releaseCounts, meetings, docs, activity, velocity] =
    await Promise.all([
      getActiveSprint(ctx, workspace.id, project.key),
      listTickets(ctx, workspace.id, project.key, { assigneeId: ctx.userId, openOnly: true }),
      project.triageEnabled ? countTickets(ctx, workspace.id, project.key, { inTriage: true }) : Promise.resolve(0),
      countTickets(ctx, workspace.id, project.key, { blockedOnly: true, openOnly: true }),
      countTickets(ctx, workspace.id, project.key, { unassigned: true, openOnly: true }),
      listReleases(ctx, workspace.id, project.key),
      releaseTicketCounts(ctx, workspace.id, project.key),
      listMeetings(ctx, workspace.id, { scope: "upcoming", today, limit: 3, projectKey: project.key }),
      recentProjectDocs(ctx, workspace.id, project.id, 5),
      recentProjectActivity(ctx, workspace.id, project.key, 6),
      getRecentVelocityAverage(ctx, workspace.id, project.key),
    ]);

  // One dependent query: the burndown needs the active sprint's id.
  const burndown = sprint ? await sprintBurndown(ctx, workspace.id, project.key, sprint.id, locale) : [];
  const myWork = [...myTickets].sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]).slice(0, 6);
  const nextRelease =
    releases.find((release) => release.state === "active") ?? releases.find((release) => release.state === "planned") ?? null;
  const nextProgress = nextRelease ? (releaseCounts.get(nextRelease.id) ?? { total: 0, done: 0 }) : null;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("overview")]} />
      <ProjectPageHeader
        section="overview"
        nav={nav}
        workspaceSlug={ws}
        projectKey={project.key}
        actions={
          <>
            <Button asChild variant="secondary" size="sm">
              <Link href={`${base}/board`}>{nav("board")}</Link>
            </Button>
            <Button asChild variant="secondary" size="sm">
              <Link href={`${base}/reports`}>{nav("reports")}</Link>
            </Button>
          </>
        }
      />
      <PageBody>
        <div className="grid gap-4 lg:grid-cols-3">
          {sprint ? (
            <SprintCard sprint={sprint} burndown={burndown} velocity={velocity} locale={locale} />
          ) : (
            <HomeSectionCard title={t("sprint")} className="lg:col-span-2">
              <EmptyState
                title={t("noSprint")}
                action={
                  <Button asChild variant="secondary" size="sm">
                    <Link href={`${base}/sprints`}>{t("planSprint")}</Link>
                  </Button>
                }
              />
            </HomeSectionCard>
          )}

          <HomeSectionCard title={t("needsAttention")}>
            <div className="flex flex-col gap-2">
              {project.triageEnabled ? (
                <Link href={`${base}/triage`} className="rounded-lg transition-colors hover:bg-accent/60">
                  <StatTile label={t("triage")} value={triageCount} />
                </Link>
              ) : null}
              <StatTile label={t("blocked")} value={blockedCount} />
              <StatTile label={t("unassigned")} value={unassignedCount} />
            </div>
          </HomeSectionCard>

          <HomeSectionCard title={t("myWork")} meta={t("myWorkMeta", { count: myTickets.length })} className="lg:col-span-2">
            {myWork.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">{t("nothingAssigned")}</p>
            ) : (
              <div className="divide-y divide-border">
                {myWork.map((ticket) => (
                  <Link
                    key={ticket.id}
                    href={`/w/${workspace.slug}/tickets/${formatTicketKey(ticket.projectKey, ticket.number)}`}
                    className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 sm:h-8 sm:flex-nowrap sm:py-0 px-2 transition-colors hover:bg-accent/60"
                  >
                    <TypeDot type={ticket.type} color={ticket.typeColor} label={ticket.typeName} />
                    <TicketKey projectKey={ticket.projectKey} number={ticket.number} className="mr-auto sm:mr-0" />
                    <span className="order-last line-clamp-2 basis-full break-words pl-4 sm:pl-0 sm:order-none sm:block sm:min-w-0 sm:flex-1 sm:basis-auto sm:truncate text-sm">
                      {ticket.title}
                    </span>
                    {ticket.blocked ? <Lozenge tone="danger">{t("blockedFlag")}</Lozenge> : null}
                    <PriorityIcon priority={ticket.priority} />
                    <StatusLozenge category={ticket.category} label={ticket.statusName} />
                  </Link>
                ))}
              </div>
            )}
          </HomeSectionCard>

          <HomeSectionCard
            title={t("nextRelease")}
            actions={
              <Button asChild variant="ghost" size="sm">
                <Link href={`${base}/releases`}>{t("allReleases")}</Link>
              </Button>
            }
          >
            {nextRelease && nextProgress ? (
              <div className="flex flex-col gap-3 px-1 py-1">
                <div className="flex items-center gap-2">
                  <Rocket aria-hidden="true" className="size-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{nextRelease.name}</span>
                  <Lozenge tone={RELEASE_TONES[nextRelease.state]}>{te(`releaseState.${nextRelease.state}`)}</Lozenge>
                </div>
                {nextRelease.releaseDate ? (
                  <p className="text-xs text-muted-foreground">{t("releasesOn", { date: formatDate(nextRelease.releaseDate, locale) })}</p>
                ) : null}
                <Progress value={nextProgress.done} max={Math.max(nextProgress.total, 1)} aria-label={t("releaseProgress")} />
                <p className="text-xs text-muted-foreground">{t("releaseDone", { done: nextProgress.done, total: nextProgress.total })}</p>
              </div>
            ) : (
              <p className="px-2 py-3 text-xs text-muted-foreground">{t("noRelease")}</p>
            )}
          </HomeSectionCard>

          <HomeSectionCard
            title={t("upcomingMeetings")}
            actions={
              <Button asChild variant="ghost" size="sm">
                <Link href={`/w/${workspace.slug}/meetings?project=${project.key}`}>
                  <CalendarDays aria-hidden="true" className="size-4 text-muted-foreground" />
                  {t("allMeetings")}
                </Link>
              </Button>
            }
          >
            {meetings.items.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">{t("noMeetings")}</p>
            ) : (
              <div className="divide-y divide-border">
                {meetings.items.map((meeting) => (
                  <Link
                    key={meeting.id}
                    href={`/w/${workspace.slug}/meetings/${meeting.id}`}
                    className="flex h-8 items-center gap-2 px-2 transition-colors hover:bg-accent/60"
                  >
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">{formatDate(meeting.meetingDate, locale)}</span>
                    <span className="min-w-0 flex-1 truncate text-sm">{meeting.title}</span>
                  </Link>
                ))}
              </div>
            )}
          </HomeSectionCard>

          {docs.length ? (
            <HomeSectionCard title={t("docsTitle")} className="lg:col-span-2">
              <div className="divide-y divide-border">
                {docs.map((doc) => (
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

          <HomeSectionCard title={t("recentActivity")} className="lg:col-span-2">
            {activity.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">{t("noActivity")}</p>
            ) : (
              <div className="divide-y divide-border">
                {activity.map((event) => (
                  <div key={event.id} className="flex h-8 items-center gap-2 px-2 text-sm">
                    <PersonLink id={event.actorId} className="inline-flex min-w-0 items-center gap-2">
                      <UserAvatar id={event.actorId} name={event.actorName} src={event.actorAvatarUrl} className="size-4" />
                      <span className="shrink-0 text-muted-foreground">{event.actorName}</span>
                    </PersonLink>
                    <span className="shrink-0 text-xs text-muted-foreground">{t(ACTIVITY_KEYS[event.type] ?? "activityUpdated")}</span>
                    <TicketKey projectKey={event.projectKey} number={event.number} />
                    <span className="min-w-0 flex-1 truncate">{event.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatDate(event.createdAt, locale)}</span>
                  </div>
                ))}
              </div>
            )}
          </HomeSectionCard>
        </div>
      </PageBody>
    </>
  );
}
