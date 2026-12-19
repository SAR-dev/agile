"use client";

import { ArrowUpRight, FileText } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { NavProgress } from "@/components/shell/nav-progress";
import { UserAvatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export type SpaceCardProps = {
  name: string;
  spaceKey: string;
  description?: string;
  pageCount?: number;
  updatedAt?: string;
  members?: { id: string; name: string; avatarUrl?: string | null }[];
  /** Real link for the open arrow (prefetch, new tab, top progress bar). */
  href?: string;
  onOpen?: () => void;
  className?: string;
};

export function SpaceCard({ name, spaceKey, description, pageCount, updatedAt, members, href, onOpen, className }: SpaceCardProps) {
  const t = useTranslations("wiki");
  return (
    <div
      data-slot="space-card"
      className={cn(
        "flex flex-col gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:border-border-strong",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-subtle font-mono text-xs font-semibold uppercase text-primary-strong"
          >
            {spaceKey.slice(0, 2)}
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold">{name}</h3>
            <p className="font-mono text-xs text-muted-foreground">{spaceKey}</p>
          </div>
        </div>
        {href ? (
          <Link
            href={href}
            aria-label={t("openSpace", { name })}
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <NavProgress />
            <ArrowUpRight className="size-4" />
          </Link>
        ) : (
          <button
            type="button"
            onClick={onOpen}
            aria-label={t("openSpace", { name })}
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <ArrowUpRight className="size-4" />
          </button>
        )}
      </div>
      <p className="line-clamp-2 text-sm text-muted-foreground">{description ?? t("noDescription")}</p>
      <div className="flex items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <FileText className="size-4" /> {t("pageCount", { count: pageCount ?? 0 })}
        </span>
        <div className="flex items-center gap-2">
          {members?.slice(0, 3).map((member) => (
            <UserAvatar key={member.id} id={member.id} name={member.name} src={member.avatarUrl} className="size-5" />
          ))}
          <span>{t("updated", { time: updatedAt ?? t("justNow") })}</span>
        </div>
      </div>
    </div>
  );
}
