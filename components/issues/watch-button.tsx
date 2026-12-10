"use client";

import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type IssuePerson = { id: string; name: string; avatarUrl?: string | null };

type WatchButtonProps = {
  watching?: boolean;
  count?: number;
  onToggle?: (watching: boolean) => void;
  className?: string;
};

/** Watch toggle with the current watcher count. */
function WatchButton({ watching = false, count = 0, onToggle, className }: WatchButtonProps) {
  const t = useTranslations("issues");
  const Icon = watching ? EyeOff : Eye;
  return (
    <Button
      type="button"
      data-slot="watch-button"
      variant="secondary"
      size="sm"
      aria-pressed={watching}
      aria-label={watching ? t("unwatchAria", { count }) : t("watchAria", { count })}
      className={cn(watching && "bg-primary-subtle text-primary-strong", className)}
      onClick={() => onToggle?.(!watching)}
    >
      <Icon className="size-4" />
      {watching ? t("watching") : t("watch")}
      <span className="font-mono text-xs text-muted-foreground">{count}</span>
    </Button>
  );
}

function WatcherAvatars({ watchers, max = 3 }: { watchers: IssuePerson[]; max?: number }) {
  const t = useTranslations("issues");
  const shown = watchers.slice(0, max);
  const extra = watchers.length - shown.length;
  return (
    <span
      data-slot="watcher-avatars"
      role="img"
      aria-label={t("watchersAria", { count: watchers.length })}
      className="flex items-center -space-x-0.5"
    >
      {shown.map((watcher) => (
        <UserAvatar key={watcher.id} id={watcher.id} name={watcher.name} src={watcher.avatarUrl} className="size-6 ring-2 ring-card" />
      ))}
      {extra > 0 ? (
        <span className="flex size-6 items-center justify-center rounded-full bg-muted text-[11px] text-muted-foreground ring-2 ring-card">
          +{extra}
        </span>
      ) : null}
    </span>
  );
}

export { WatchButton, WatcherAvatars };
