"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { TypeDot } from "@/components/ui/ticket-meta";
import { cn } from "@/lib/utils";

type SwimlaneHeaderProps = {
  groupBy: "assignee" | "epic";
  label: string;
  avatar?: { id: string; name: string; avatarUrl?: string | null } | null;
  count?: number;
  points?: number;
  collapsed?: boolean;
  onToggle?: () => void;
  className?: string;
};

/** Horizontal group header; groups are by assignee or by epic. */
function SwimlaneHeader({ groupBy, label, avatar, count, points, collapsed, onToggle, className }: SwimlaneHeaderProps) {
  const t = useTranslations("board");
  const Icon = collapsed ? ChevronRight : ChevronDown;

  return (
    <div data-slot="swimlane-header" className={cn("flex h-8 items-center gap-2 border-b border-border", className)}>
      <button
        type="button"
        aria-label={collapsed ? t("expand", { label }) : t("collapse", { label })}
        aria-expanded={!collapsed}
        onClick={onToggle}
        className="rounded-md p-0.5 text-muted-foreground hover:bg-accent"
      >
        <Icon className="size-4" />
      </button>
      {groupBy === "assignee" ? (
        <UserAvatar id={avatar?.id ?? label} name={avatar?.name ?? label} src={avatar?.avatarUrl} className="size-5" />
      ) : (
        <TypeDot type="epic" />
      )}
      <span className="font-semibold">{label}</span>
      <span className="text-xs text-muted-foreground">{t("ticketCount", { count: count ?? 0 })}</span>
      <div className="flex-1" />
      <span className="text-xs text-muted-foreground">{t("points", { count: points ?? 0 })}</span>
    </div>
  );
}

export type { SwimlaneHeaderProps };
export { SwimlaneHeader };
