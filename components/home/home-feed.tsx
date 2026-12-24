import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { HomeSectionCard } from "@/components/home/home-section-card";
import { PersonLink } from "@/components/people/person-link";
import { UserAvatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { TicketKey } from "@/components/ui/ticket-meta";
import { formatDate, formatDateTime } from "@/lib/format/date";
import type { WorkspaceFeed as WorkspaceFeedData } from "@/lib/reports/dashboard";
import { toSearchParams } from "@/lib/search-params";
import { formatTicketKey } from "@/lib/utils";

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

/**
 * The Home widgets folded in from the retired dashboard: workspace activity and
 * saved views, as separate views for the Home sidebar (section 7). Split out of
 * the Home page to keep that file under the size ratchet; it owns its catalog
 * lookups.
 */
export async function ActivityCard({ feed, base, locale }: { feed: WorkspaceFeedData; base: string; locale: string }) {
  const td = await getTranslations("dashboard");
  return (
    <HomeSectionCard title={td("activityTitle")}>
      {feed.recentActivity.length === 0 ? (
        <p className="px-2 py-3 text-xs text-muted-foreground">{td("activityEmpty")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {feed.recentActivity.map((activity) => {
            const key = formatTicketKey(activity.projectKey, activity.number);
            return (
              <li key={activity.id} className="flex items-center gap-2 py-1.5 text-sm">
                <PersonLink id={activity.actorId} className="shrink-0">
                  <UserAvatar id={activity.actorId} name={activity.actorName} src={activity.actorAvatarUrl} className="size-5 shrink-0" />
                </PersonLink>
                <span className="min-w-0 flex-1 truncate">
                  <PersonLink id={activity.actorId} className="">
                    <span className="font-medium">{activity.actorName}</span>
                  </PersonLink>{" "}
                  {td((ACTIVITY_KEYS[activity.type] ?? "actEvent") as "actCreated")}{" "}
                  <Link href={`${base}/tickets/${key}`} className="font-medium hover:text-primary hover:underline">
                    <TicketKey projectKey={activity.projectKey} number={activity.number} />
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
  );
}

export async function SavedViewsCard({ feed, base }: { feed: WorkspaceFeedData; base: string }) {
  const td = await getTranslations("dashboard");
  return (
    <HomeSectionCard title={td("savedTitle")}>
      {feed.savedViews.length === 0 ? (
        <p className="px-2 py-3 text-xs text-muted-foreground">{td("savedEmpty")}</p>
      ) : (
        <div className="divide-y divide-border">
          {feed.savedViews.map((view) => {
            const qs = toSearchParams(view.params).toString();
            return (
              <Link
                key={view.id}
                href={`${base}/p/${view.projectKey}/tickets${qs ? `?${qs}` : ""}`}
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
  );
}

/** Recently updated wiki pages for the Home grid. */
export async function RecentWikiCard({
  updates,
  spaceNames,
  base,
  locale,
}: {
  updates: {
    id: string;
    title: string;
    spaceKey: string;
    spaceName: string;
    editorName: string | null;
    editorId: string | null;
    editorAvatarUrl?: string | null;
    updatedAt: string;
  }[];
  spaceNames: Map<string, string>;
  base: string;
  locale: string;
}) {
  const t = await getTranslations("home");
  return (
    <HomeSectionCard title={t("recentWikiUpdates")}>
      {updates.length === 0 ? (
        <EmptyState title={t("noRecentWiki")} />
      ) : (
        <div className="divide-y divide-border">
          {updates.map((page) => (
            <Link
              key={page.id}
              href={`${base}/wiki/${page.spaceKey}/${page.id}`}
              className="flex items-center gap-2 px-2 py-1.5 transition-colors hover:bg-accent/60"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{page.title}</p>
                <p className="truncate text-xs text-muted-foreground">{spaceNames.get(page.spaceKey) ?? page.spaceName}</p>
              </div>
              <UserAvatar name={page.editorName ?? t("unknown")} id={page.editorId ?? ""} src={page.editorAvatarUrl} className="size-6" />
              <span className="shrink-0 text-xs text-muted-foreground">{formatDate(page.updatedAt, locale)}</span>
            </Link>
          ))}
        </div>
      )}
    </HomeSectionCard>
  );
}
