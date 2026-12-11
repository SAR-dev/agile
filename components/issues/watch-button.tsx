"use client";

import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type IssuePerson = { id: string; name: string; avatarUrl?: string | null };

export type WatchTarget = "issue" | "page" | "space";

type WatchButtonProps = {
  watching?: boolean;
  count?: number;
  /** Wave 0 extension: page/space targets beside the issue target. */
  target?: WatchTarget;
  /** Optional temporary-watch expiry (pre-formatted), shown as a muted suffix. */
  expiryLabel?: string;
  onToggle?: (watching: boolean) => void;
  className?: string;
};

/** Watch toggle with the current watcher count. Wave 0: page/space targets and optional expiry. */
function WatchButton({ watching = false, count = 0, target = "issue", expiryLabel, onToggle, className }: WatchButtonProps) {
  const t = useTranslations("issues");
  const tw = useTranslations("wave0.watch");
  const Icon = watching ? EyeOff : Eye;
  const label = watching
    ? target === "page"
      ? tw("watchingPage")
      : target === "space"
        ? tw("watchingSpace")
        : t("watching")
    : target === "page"
      ? tw("watchPage")
      : target === "space"
        ? tw("watchSpace")
        : t("watch");
  return (
    <Button
      type="button"
      data-slot="watch-button"
      data-watch-target={target}
      variant="secondary"
      size="sm"
      aria-pressed={watching}
      aria-label={
        watching
          ? target === "page"
            ? t("unwatchPageAria", { count })
            : target === "space"
              ? t("unwatchSpaceAria", { count })
              : t("unwatchAria", { count })
          : target === "page"
            ? t("watchPageAria", { count })
            : target === "space"
              ? t("watchSpaceAria", { count })
              : t("watchAria", { count })
      }
      className={cn(watching && "bg-primary-subtle text-primary-strong", className)}
      onClick={() => onToggle?.(!watching)}
    >
      <Icon className="size-4" />
      {label}
      <span className="font-mono text-xs text-muted-foreground">{count}</span>
      {expiryLabel ? <span className="text-xs whitespace-nowrap text-muted-foreground">{expiryLabel}</span> : null}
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
