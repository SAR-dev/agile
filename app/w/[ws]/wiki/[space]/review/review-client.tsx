"use client";

import { BellRing } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { nudgeStalePageAction, verifyPageAction } from "@/app/actions/wiki-pages";
import { Button } from "@/components/ui/button";
import { VerificationBadge } from "@/components/wiki/verification-badge";
import { formatDate } from "@/lib/format/date";
import type { StalePageItem } from "@/lib/wiki/stale";
import type { ReviewQueueItem } from "@/lib/wiki/verification";

/** Review queue (C1): pages due for re-verification or stale, with one-click verify. */
export function ReviewClient({
  workspaceId,
  spaceKey,
  base,
  items,
  stale = [],
}: {
  workspaceId: string;
  spaceKey: string;
  base: string;
  items: ReviewQueueItem[];
  stale?: StalePageItem[];
}) {
  const t = useTranslations("wikiPage");
  const terr = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<"all" | "due" | "stale">("all");

  const verify = async (item: ReviewQueueItem) => {
    if (busyId) return;
    setBusyId(item.pageId);
    try {
      const result = await verifyPageAction({ workspaceId, spaceKey, pageId: item.pageId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("pageVerified"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBusyId(null);
    }
  };

  const remind = async (item: StalePageItem) => {
    if (busyId) return;
    setBusyId(item.pageId);
    try {
      const result = await nudgeStalePageAction({ workspaceId, spaceKey, pageId: item.pageId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(result.data.notified ? t("staleReminderSent", { name: item.owner?.name ?? "" }) : t("staleReminderDeduped"));
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBusyId(null);
    }
  };

  const emptyDue = (
    <p className="rounded-lg border border-border bg-card px-3 py-6 text-center text-sm text-muted-foreground">{t("reviewQueueEmpty")}</p>
  );
  const emptyStale = (
    <p className="rounded-lg border border-border bg-card px-3 py-6 text-center text-sm text-muted-foreground">{t("staleEmpty")}</p>
  );

  if (items.length === 0 && stale.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-card px-3 py-6 text-sm text-muted-foreground">
        <p>{t("reviewQueueEmpty")}</p>
        <Button asChild size="sm" variant="secondary">
          <Link href={`${base}/pages`}>{t("allPages")}</Link>
        </Button>
      </div>
    );
  }

  const filters = [
    { value: "all", label: t("filterAll"), count: items.length + stale.length },
    { value: "due", label: t("filterDue"), count: items.length },
    { value: "stale", label: t("staleTitle"), count: stale.length },
  ] as const;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-1">
        {filters.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={filter === option.value}
            onClick={() => setFilter(option.value)}
            className={
              filter === option.value
                ? "rounded-full bg-primary-subtle px-2.5 py-1 text-xs font-medium text-primary-strong"
                : "rounded-full px-2.5 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            }
          >
            {option.label} <span className="tabular-nums opacity-70">{option.count}</span>
          </button>
        ))}
      </div>

      {filter !== "stale" ? (
        items.length === 0 ? (
          emptyDue
        ) : (
          <div className="divide-y divide-border rounded-lg border border-border bg-card">
            {items.map((item) => (
              <div key={item.pageId} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <Link href={`${base}/${item.pageId}`} className="min-w-0 flex-1 truncate text-sm font-medium hover:text-primary">
                  {item.title}
                </Link>
                <VerificationBadge state={item.state} owner={item.owner?.name ?? undefined} />
                <span className="text-xs text-muted-foreground">
                  {item.dueOn
                    ? t("queueDue", { date: formatDate(item.dueOn, locale) })
                    : t("queueUpdated", { date: formatDate(item.updatedAt, locale) })}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busyId !== null}
                  aria-busy={busyId === item.pageId || undefined}
                  onClick={() => void verify(item)}
                >
                  {t("markVerified")}
                </Button>
              </div>
            ))}
          </div>
        )
      ) : null}

      {filter !== "due" ? (
        <section className="flex flex-col gap-2" aria-label={t("staleTitle")}>
          <h2 className="text-base font-semibold">{t("staleTitle")}</h2>
          {stale.length === 0 ? (
            emptyStale
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border bg-card">
              {stale.map((item) => (
                <div key={item.pageId} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <Link href={`${base}/${item.pageId}`} className="min-w-0 flex-1 truncate text-sm font-medium hover:text-primary">
                    {item.title}
                  </Link>
                  <VerificationBadge state="stale" owner={item.owner?.name ?? undefined} />
                  <span className="text-xs text-muted-foreground">
                    {item.lastViewedOn ? t("staleLastViewed", { date: formatDate(item.lastViewedOn, locale) }) : t("staleNeverViewed")}
                    {" · "}
                    {t("queueUpdated", { date: formatDate(item.updatedAt, locale) })}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busyId !== null || !item.owner}
                    aria-busy={busyId === item.pageId || undefined}
                    onClick={() => void remind(item)}
                  >
                    <BellRing className="size-4" /> {t("remindOwner")}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
