"use client";

import { useTranslations } from "next-intl";
import type * as React from "react";

const LINK = "text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-60";

/** Preview / expand / older / fewer controls above a flat reply list. Same controls everywhere. */
export function CommentReplyList({
  total,
  loaded,
  expanded,
  hasOlder,
  loading,
  onToggle,
  onLoadOlder,
  children,
}: {
  total: number;
  loaded: number;
  expanded: boolean;
  hasOlder: boolean;
  loading?: boolean;
  onToggle?: () => void;
  onLoadOlder?: () => void;
  /** The visible reply rows. */
  children: React.ReactNode;
}) {
  const t = useTranslations("tickets");
  const visibleCount = expanded ? loaded : Math.min(loaded, 2);
  const hiddenCount = total - visibleCount;
  const showView = hiddenCount > 0 && !expanded;
  const showOlder = expanded && hasOlder;
  const showFewer = expanded && loaded > 2;
  return (
    <>
      {showView || showOlder || showFewer ? (
        <div className="flex items-center gap-3 py-1">
          {showView ? (
            <button
              type="button"
              disabled={loading}
              aria-busy={loading || undefined}
              aria-expanded={false}
              className={LINK}
              onClick={onToggle}
            >
              {t("viewAllReplies", { count: total })}
            </button>
          ) : null}
          {showOlder ? (
            <button type="button" disabled={loading} aria-busy={loading || undefined} className={LINK} onClick={onLoadOlder}>
              {t("showOlderReplies")}
            </button>
          ) : null}
          {showFewer ? (
            <button type="button" aria-expanded className={LINK} onClick={onToggle}>
              {t("showFewerReplies")}
            </button>
          ) : null}
        </div>
      ) : null}
      {children}
    </>
  );
}
