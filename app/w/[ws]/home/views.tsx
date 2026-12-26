import { FileText, Star } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ActiveSprintMiniCard } from "@/components/home/active-sprint-mini-card";
import { ActivityCard, RecentWikiCard, SavedViewsCard } from "@/components/home/home-feed";
import { HomeSectionCard } from "@/components/home/home-section-card";
import { RecentRows, type TicketListRow } from "@/components/home/recent-starred-rows";
import { NotificationSummary } from "@/components/notifications/notification-summary";
import { EmptyState } from "@/components/ui/empty-state";
import { Lozenge, StatusLozenge } from "@/components/ui/lozenge";
import { ResultCount } from "@/components/ui/result-count";
import { type Priority, PriorityIcon, TicketKey, TypeDot } from "@/components/ui/ticket-meta";
import { formatDate } from "@/lib/format/date";
import * as notificationService from "@/lib/notifications/service";
import type { Ctx } from "@/lib/permissions/can";
import * as projectService from "@/lib/projects/service";
import { getWorkspaceFeed } from "@/lib/reports/dashboard";
import { listActiveForWorkspace } from "@/lib/sprints/queries";
import { countTickets, listTickets } from "@/lib/tickets/read-model";
import type { TicketSummary } from "@/lib/tickets/types";
import { formatTicketKey } from "@/lib/utils";
import { recentPages as loadRecentPages, starredSpaceIds as loadStarredSpaceIds } from "@/lib/wiki/read-model";
import { listSpaces } from "@/lib/wiki/spaces";

export type HomeViewContext = {
  ctx: Ctx;
  workspaceId: string;
  base: string;
  locale: string;
};

const PRIORITY_ORDER: Record<Priority, number> = { highest: 0, high: 1, medium: 2, low: 3, lowest: 4 };

function TicketRow({ base, ticket }: { base: string; ticket: TicketSummary }) {
  return (
    <Link
      key={ticket.id}
      href={`${base}/tickets/${formatTicketKey(ticket.projectKey, ticket.number)}`}
      className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 py-2 transition-colors hover:bg-accent/60 sm:h-8 sm:flex-nowrap sm:py-0"
    >
      <TypeDot type={ticket.type} color={ticket.typeColor} label={ticket.typeName} />
      <TicketKey projectKey={ticket.projectKey} number={ticket.number} />
      <span className="order-last line-clamp-2 basis-full pl-4 text-sm break-words sm:order-none sm:block sm:min-w-0 sm:flex-1 sm:basis-auto sm:truncate sm:pl-0">
        {ticket.title}
      </span>
      <PriorityIcon priority={ticket.priority} className="mr-auto sm:mr-0" />
      {ticket.sprintName ? <Lozenge tone="neutral">{ticket.sprintName}</Lozenge> : null}
      <StatusLozenge category={ticket.category} label={ticket.statusName} />
    </Link>
  );
}

/** Assigned to me (the default view): open tickets grouped by project, priority-ordered. */
export async function AssignedView({ ctx, workspaceId, base }: HomeViewContext) {
  const t = await getTranslations("home");
  const [projectRows, assignedRows, assignedTotal] = await Promise.all([
    projectService.listForWorkspace(ctx, workspaceId),
    listTickets(ctx, workspaceId, undefined, { assigneeId: ctx.userId, openOnly: true, limit: 200 }),
    countTickets(ctx, workspaceId, undefined, { assigneeId: ctx.userId, openOnly: true }),
  ]);
  const activeProjects = projectRows.filter((project) => project.archivedAt === null);
  const assigned = [...assignedRows].sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
  const groups = activeProjects
    .map((project) => ({ project, tickets: assigned.filter((ticket) => ticket.projectKey === project.key) }))
    .filter((group) => group.tickets.length > 0);

  return (
    <HomeSectionCard title={t("assignedToMe")} meta={t("openCount", { count: assignedTotal })}>
      {assigned.length === 0 ? (
        <p className="px-2 py-3 text-xs text-muted-foreground">{t("nothingAssigned")}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {groups.map(({ project, tickets }) => (
            <div key={project.id}>
              <p className="px-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                {project.name} · {project.key}
              </p>
              <div className="divide-y divide-border">
                {tickets.map((ticket) => (
                  <TicketRow key={ticket.id} base={base} ticket={ticket} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {assignedTotal > assignedRows.length ? <ResultCount shown={assignedRows.length} total={assignedTotal} /> : null}
    </HomeSectionCard>
  );
}

/** Tickets I watch, most recently updated first. */
export async function WatchingView({ ctx, workspaceId, base }: HomeViewContext) {
  const t = await getTranslations("home");
  const [rows, total] = await Promise.all([
    listTickets(ctx, workspaceId, undefined, { watchingUserId: ctx.userId, openOnly: true, limit: 200 }),
    countTickets(ctx, workspaceId, undefined, { watchingUserId: ctx.userId, openOnly: true }),
  ]);
  const watching = [...rows].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 20);
  return (
    <HomeSectionCard title={t("watching")} meta={t("openCount", { count: total })}>
      {watching.length === 0 ? (
        <p className="px-2 py-3 text-xs text-muted-foreground">{t("nothingWatching")}</p>
      ) : (
        <div className="divide-y divide-border">
          {watching.map((ticket) => (
            <TicketRow key={ticket.id} base={base} ticket={ticket} />
          ))}
        </div>
      )}
      {total > rows.length ? <ResultCount shown={rows.length} total={total} /> : null}
    </HomeSectionCard>
  );
}

/** Mentions and replies from the notification inbox. */
export async function MentionsView({ ctx, workspaceId }: HomeViewContext) {
  const [t, notifications] = await Promise.all([getTranslations("home"), notificationService.listForWorkspace(ctx, workspaceId)]);
  const mentions = notifications.filter((item) => item.kind === "mention" || item.kind === "reply").slice(0, 20);
  return (
    <HomeSectionCard title={t("mentionsAndReplies")} meta={t("recentCount", { count: mentions.length })}>
      {mentions.length === 0 ? (
        <EmptyState title={t("noMentions")} />
      ) : (
        <div className="flex flex-col">
          {mentions.map((notification) => (
            <Link
              key={notification.id}
              href={notification.targetHref}
              className="flex items-start gap-2 rounded-md px-2 py-2 transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
            >
              <NotificationSummary item={notification} />
            </Link>
          ))}
        </div>
      )}
    </HomeSectionCard>
  );
}

/** Every active sprint in the workspace as a mini card. */
export async function SprintsView({ ctx, workspaceId, base }: HomeViewContext) {
  const t = await getTranslations("home");
  const [projectRows, activeSprints] = await Promise.all([
    projectService.listForWorkspace(ctx, workspaceId),
    listActiveForWorkspace(ctx, workspaceId),
  ]);
  return (
    <HomeSectionCard title={t("activeSprints")} meta={t("inProgressCount", { count: activeSprints.length })}>
      {activeSprints.length === 0 ? (
        <EmptyState title={t("noActiveSprints")} />
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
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
  );
}

/** Recently viewed tickets and pages, with the latest wiki updates. */
export async function RecentView({ ctx, workspaceId, base, locale }: HomeViewContext) {
  const t = await getTranslations("home");
  const [tickets, pages, spaces] = await Promise.all([
    listTickets(ctx, workspaceId),
    loadRecentPages(ctx, workspaceId, 6),
    listSpaces(ctx, workspaceId),
  ]);
  const spaceNames = new Map(spaces.filter((space) => space.access !== "none").map((space) => [space.key, space.name] as const));
  const recentTickets: TicketListRow[] = [...tickets]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 8)
    .map((ticket) => ({
      id: ticket.id,
      projectKey: ticket.projectKey,
      number: ticket.number,
      title: ticket.title,
      statusName: ticket.statusName,
      category: ticket.category,
      type: ticket.type,
      meta: formatDate(ticket.updatedAt, locale),
    }));
  const recentPages = pages.slice(0, 3);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <HomeSectionCard title={t("recentlyViewed")}>
        {recentTickets.length === 0 && recentPages.length === 0 ? (
          <p className="px-2 py-3 text-xs text-muted-foreground">{t("nothingViewed")}</p>
        ) : (
          <div className="flex flex-col gap-2">
            <RecentRows items={recentTickets} />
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
      <RecentWikiCard updates={pages.slice(0, 4)} spaceNames={spaceNames} base={base} locale={locale} />
    </div>
  );
}

/** Starred projects and wiki spaces. */
export async function StarredView({ ctx, workspaceId, base }: HomeViewContext) {
  const t = await getTranslations("home");
  const [projectRows, spaces, starredProjectIds, starredSpaceIds] = await Promise.all([
    projectService.listForWorkspace(ctx, workspaceId),
    listSpaces(ctx, workspaceId),
    projectService.starredProjectIds(ctx, workspaceId),
    loadStarredSpaceIds(ctx, workspaceId),
  ]);
  const activeProjects = projectRows.filter((project) => project.archivedAt === null);
  const visibleSpaces = spaces.filter((space) => space.access !== "none");
  const starredProjects = new Set(starredProjectIds);
  const starredSpaces = new Set(starredSpaceIds);
  const starredProjectRows = activeProjects.filter((project) => starredProjects.has(project.id));
  const starredSpaceRows = visibleSpaces.filter((space) => starredSpaces.has(space.id));
  return (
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
  );
}

/** Workspace activity feed (moved from the dashboard). */
export async function ActivityView({ ctx, workspaceId, base, locale }: HomeViewContext) {
  const feed = await getWorkspaceFeed(ctx, workspaceId);
  return <ActivityCard feed={feed} base={base} locale={locale} />;
}

/** Saved views, shared ones included (moved from the dashboard). */
export async function SavedView({ ctx, workspaceId, base }: HomeViewContext) {
  const feed = await getWorkspaceFeed(ctx, workspaceId);
  return <SavedViewsCard feed={feed} base={base} />;
}
