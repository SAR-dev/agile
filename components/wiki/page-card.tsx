"use client";

import { Clock3, FileText, MessageSquare } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { PersonLink } from "@/components/people/person-link";
import { NavProgress } from "@/components/shell/nav-progress";
import { UserAvatar } from "@/components/ui/avatar";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

export type PageCardProps = {
  title: string;
  excerpt?: string;
  author: string;
  authorId?: string;
  authorAvatarUrl?: string | null;
  updatedAt?: string;
  commentCount?: number;
  draft?: boolean;
  /** Real link: the title navigates like any other anchor (prefetch, new tab) and shows the top progress bar. */
  href?: string;
  onOpen?: () => void;
  className?: string;
};

export function PageCard({
  title,
  excerpt,
  author,
  authorId,
  authorAvatarUrl,
  updatedAt,
  commentCount,
  draft,
  href,
  onOpen,
  className,
}: PageCardProps) {
  const t = useTranslations("wiki");
  const titleClassName = "min-w-0 flex-1 text-left text-sm font-semibold hover:underline";
  return (
    <div
      data-slot="page-card"
      className={cn(
        "flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-card p-4 transition-colors hover:border-border-strong hover:bg-accent/40",
        className,
      )}
    >
      <div className="flex items-start gap-2">
        <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        {href ? (
          <Link href={href} className={titleClassName}>
            <NavProgress />
            <span className="line-clamp-2">{title}</span>
          </Link>
        ) : (
          <button type="button" onClick={onOpen} className={titleClassName}>
            <span className="line-clamp-2">{title}</span>
          </button>
        )}
        {draft ? <Lozenge>{t("draft")}</Lozenge> : null}
      </div>
      <p className="line-clamp-2 text-sm text-muted-foreground">{excerpt ?? t("noContent")}</p>
      <div className="flex items-center gap-2 border-t border-border pt-2 text-xs text-muted-foreground">
        <PersonLink id={authorId} className="inline-flex min-w-0 items-center gap-2">
          <UserAvatar id={authorId} name={author} src={authorAvatarUrl} className="size-5" />
          <span className="truncate">{author}</span>
        </PersonLink>
        <span aria-hidden="true">·</span>
        <span className="flex items-center gap-1">
          <Clock3 className="size-4" /> {updatedAt ?? t("justNow")}
        </span>
        {commentCount ? (
          <span className="ml-auto flex items-center gap-1">
            <MessageSquare className="size-4" /> {commentCount}
          </span>
        ) : null}
      </div>
    </div>
  );
}
