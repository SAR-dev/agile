"use client";

import { CornerUpLeft, type LucideIcon, MoreHorizontal, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** Quiet text action: muted, no border, 44px touch target on small screens. */
export const ACTION_BUTTON =
  "h-6 px-2 text-xs font-normal text-muted-foreground hover:bg-transparent hover:text-foreground max-md:min-h-11 max-md:min-w-11";

export type CommentMenuItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
};

/**
 * The single action line under a comment: Reply, React (slot) and a "more" menu.
 * Visible at low contrast on desktop, full on hover or keyboard focus, always full on touch.
 * The parent row must be `group/comment`.
 */
export function CommentActions({
  onReply,
  onReopen,
  reopenDisabled,
  react,
  menu = [],
  className,
}: {
  onReply?: () => void;
  /** Closed threads show this beside Reply, not tucked in the menu. */
  onReopen?: () => void;
  reopenDisabled?: boolean;
  /** A `ReactionEmojiPicker` (or anything that renders a quiet action). */
  react?: React.ReactNode;
  menu?: CommentMenuItem[];
  className?: string;
}) {
  const t = useTranslations("tickets");
  if (!onReply && !onReopen && !react && menu.length === 0) return null;
  const normal = menu.filter((item) => !item.danger);
  const danger = menu.filter((item) => item.danger);
  return (
    <div
      data-slot="comment-toolbar"
      className={cn(
        "-ml-2 mt-1 flex flex-wrap items-center gap-0.5 transition-opacity md:opacity-60 md:group-hover/comment:opacity-100 md:group-focus-within/comment:opacity-100 md:focus-within:opacity-100",
        className,
      )}
    >
      {onReply ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={t("replyToComment")}
          title={t("reply")}
          className={ACTION_BUTTON}
          onClick={onReply}
        >
          <CornerUpLeft className="size-3.5" />
        </Button>
      ) : null}
      {onReopen ? (
        <Button type="button" variant="ghost" size="sm" disabled={reopenDisabled} className={ACTION_BUTTON} onClick={onReopen}>
          <RotateCcw className="size-3.5" /> {t("reopenThread")}
        </Button>
      ) : null}
      {react}
      {menu.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={t("moreActions")}
              title={t("moreActions")}
              className={ACTION_BUTTON}
            >
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {normal.map((item) => (
              <DropdownMenuItem key={item.id} disabled={item.disabled} onSelect={item.onSelect}>
                <item.icon className="size-4" /> {item.label}
              </DropdownMenuItem>
            ))}
            {normal.length > 0 && danger.length > 0 ? <DropdownMenuSeparator /> : null}
            {danger.map((item) => (
              <DropdownMenuItem key={item.id} variant="destructive" disabled={item.disabled} onSelect={item.onSelect}>
                <item.icon className="size-4" /> {item.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}
