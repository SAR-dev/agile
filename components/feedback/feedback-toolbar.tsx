"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type ListQuery, listHref, parseListQuery } from "@/lib/feedback/query";
import { FEEDBACK_KINDS, FEEDBACK_STATUSES } from "@/lib/feedback/schemas";
import { cn } from "@/lib/utils";

const ALL = "all";

/** Type, status and sort live in the URL, so a filtered list can be shared and survives reload. */
export function FeedbackToolbar({ query }: { query: ListQuery }) {
  const t = useTranslations("feedback");
  const router = useRouter();
  const apply = (change: Record<string, string>) => {
    const next = parseListQuery({ kind: query.kind, status: query.status, sort: query.sort, ...change });
    router.replace(listHref(next), { scroll: false });
  };
  const segments = (label: string, items: { key: string; text: string; href: string; active: boolean }[]) => (
    <nav aria-label={label} className="flex max-w-full flex-wrap gap-0.5 rounded-lg border border-border bg-card p-0.5">
      {items.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          scroll={false}
          aria-current={item.active ? "page" : undefined}
          className={cn(
            "rounded-md px-2.5 py-1 text-sm font-medium text-muted-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
            item.active && "bg-primary-subtle text-primary-strong hover:bg-primary-subtle",
          )}
        >
          {item.text}
        </Link>
      ))}
    </nav>
  );

  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
      {segments(
        t("statusLabel"),
        [undefined, ...FEEDBACK_STATUSES].map((status) => ({
          key: status ?? ALL,
          text: status ? t(`status.${status}`) : t("allStatuses"),
          href: listHref({ kind: query.kind, sort: query.sort, status }),
          active: query.status === status,
        })),
      )}
      <div className="flex flex-wrap items-center gap-2">
        {segments(
          t("kindLabel"),
          [undefined, ...FEEDBACK_KINDS].map((kind) => ({
            key: kind ?? ALL,
            text: kind ? t(`kind.${kind}`) : t("allKinds"),
            href: listHref({ status: query.status, sort: query.sort, kind }),
            active: query.kind === kind,
          })),
        )}
        <Select value={query.sort} onValueChange={(sort) => apply({ sort })}>
          <SelectTrigger aria-label={t("sortLabel")} className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="votes">{t("sortVotes")}</SelectItem>
            <SelectItem value="newest">{t("sortNewest")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
