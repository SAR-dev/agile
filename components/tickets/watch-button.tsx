"use client";

import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type TicketPerson = { id: string; name: string; avatarUrl?: string | null };

export type WatchTarget = "ticket" | "page" | "space";

type WatchButtonProps = {
  watching?: boolean;
  count?: number;
  disabled?: boolean;
  /** Wave 0 extension: page/space targets beside the ticket target. */
  target?: WatchTarget;
  /** Optional temporary-watch expiry (pre-formatted), shown as a muted suffix. */
  expiryLabel?: string;
  /** Match the sibling buttons in the row: `sm` (28px, default) or `default` (32px). */
  size?: "sm" | "default";
  /** Icon and count only, for tight rows. The label stays as screen-reader text and the tooltip. */
  compact?: boolean;
  onToggle?: (watching: boolean) => void;
  className?: string;
};

/** Watch toggle with the current watcher count. Wave 0: page/space targets and optional expiry. No aria-label: the name comes from the label (screen-reader only when `compact`), count and expiry, so they can never drift apart. */
function WatchButton({
  watching = false,
  count = 0,
  disabled,
  target = "ticket",
  expiryLabel,
  size = "sm",
  compact = false,
  onToggle,
  className,
}: WatchButtonProps) {
  const t = useTranslations("tickets");
  const tw = useTranslations("sharedUi.watch");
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
      size={size}
      disabled={disabled}
      aria-busy={disabled || undefined}
      aria-pressed={watching}
      title={compact ? label : undefined}
      className={cn(watching && "bg-primary-subtle text-primary-strong", compact && "gap-1.5 px-2", className)}
      onClick={() => onToggle?.(!watching)}
    >
      <Icon className="size-4" />
      <span className={compact ? "sr-only" : undefined}>{label}</span>
      <span className="font-mono text-xs text-muted-foreground">{count}</span>
      {expiryLabel ? <span className="text-xs whitespace-nowrap text-muted-foreground">{expiryLabel}</span> : null}
    </Button>
  );
}

function WatcherAvatars({ watchers, max = 3 }: { watchers: TicketPerson[]; max?: number }) {
  const t = useTranslations("tickets");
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
