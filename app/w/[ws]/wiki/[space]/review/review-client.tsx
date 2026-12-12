"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { verifyPageAction } from "@/app/actions/wiki-pages";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { VerificationBadge } from "@/components/wiki/verification-badge";
import { formatDate } from "@/lib/format/date";
import type { ReviewQueueItem } from "@/lib/wiki/verification";

/** Review queue (C1): pages due for re-verification or stale, with one-click verify. */
export function ReviewClient({
  workspaceId,
  spaceKey,
  base,
  items,
}: {
  workspaceId: string;
  spaceKey: string;
  base: string;
  items: ReviewQueueItem[];
}) {
  const t = useTranslations("wikiPage");
  const locale = useLocale();
  const router = useRouter();
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const verify = async (item: ReviewQueueItem) => {
    setBusyId(item.pageId);
    const result = await verifyPageAction({ workspaceId, spaceKey, pageId: item.pageId });
    setBusyId(null);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    toast.success(t("pageVerified"));
    router.refresh();
  };

  if (items.length === 0) return <EmptyState title={t("reviewQueueEmpty")} />;

  return (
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
          <Button type="button" size="sm" variant="secondary" disabled={busyId === item.pageId} onClick={() => void verify(item)}>
            {t("markVerified")}
          </Button>
        </div>
      ))}
    </div>
  );
}
