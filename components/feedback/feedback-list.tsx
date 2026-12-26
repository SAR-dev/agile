import { Image as ImageIcon, MessageSquare, MessageSquarePlus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { listPosts } from "@/lib/feedback/posts";
import { type ListQuery, listHref } from "@/lib/feedback/query";
import { formatDateTime } from "@/lib/format/date";
import { KindBadge, StatusBadge } from "./badges";
import { VoteButton } from "./vote-button";

type Item = Awaited<ReturnType<typeof listPosts>>["items"][number];

export function FeedbackList({
  items,
  hasMore,
  query,
  locale,
  timeZone,
}: {
  items: Item[];
  hasMore: boolean;
  query: ListQuery;
  locale: string;
  timeZone: string;
}) {
  const t = useTranslations("feedback");
  const filtered = Boolean(query.kind || query.status);
  const paged = query.page > 1 || hasMore;

  return (
    <div className="flex flex-col gap-3">
      {items.length === 0 ? (
        <EmptyState
          icon={<MessageSquarePlus aria-hidden="true" />}
          title={filtered ? t("emptyFiltered") : `${t("empty")} ${t("emptyHint")}`}
          action={
            filtered ? (
              <Button asChild variant="secondary" size="sm">
                <Link href={listHref({ sort: query.sort })}>{t("clearFilters")}</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul aria-label={t("listLabel")} className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
          {items.map((post) => (
            <li key={post.id} className="flex items-start gap-3 px-3 py-3.5 transition-colors hover:bg-muted sm:gap-4 sm:px-4">
              <VoteButton postId={post.id} title={post.title} votes={post.votes} voted={post.voted} />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/feedback/${post.id}`}
                    className="text-base font-semibold break-words hover:text-primary-strong hover:underline"
                  >
                    {post.title}
                  </Link>
                  <KindBadge kind={post.kind} />
                  <span className="sm:hidden">
                    <StatusBadge status={post.status} />
                  </span>
                </div>
                <p className="line-clamp-1 [overflow-wrap:anywhere] text-neutral-strong">{post.excerpt}</p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span>
                    {t("byline", { author: post.authorName, date: formatDateTime(post.createdAt.toISOString(), locale, timeZone) })}
                  </span>
                  <span className="flex items-center gap-1">
                    <MessageSquare aria-hidden="true" className="size-3.5" />
                    {t("replyCount", { count: post.replies })}
                  </span>
                  {post.photoCount > 0 ? (
                    <span className="flex items-center gap-1">
                      <ImageIcon aria-hidden="true" className="size-3.5" />
                      {t("photoCount", { count: post.photoCount })}
                    </span>
                  ) : null}
                </div>
              </div>
              <span className="hidden sm:block">
                <StatusBadge status={post.status} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {paged ? (
        <nav aria-label={t("pageNumber", { page: query.page })} className="flex items-center justify-end gap-2">
          <span className="text-xs text-muted-foreground">{t("pageNumber", { page: query.page })}</span>
          {query.page > 1 ? (
            <Button asChild variant="secondary" size="sm">
              <Link href={listHref({ ...query, page: query.page - 1 })}>{t("previous")}</Link>
            </Button>
          ) : null}
          {hasMore ? (
            <Button asChild variant="secondary" size="sm">
              <Link href={listHref({ ...query, page: query.page + 1 })}>{t("next")}</Link>
            </Button>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
