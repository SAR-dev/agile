"use client";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { PersonLink } from "@/components/people/person-link";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

export type WatchReason = "reporter" | "assignee" | "mentioned" | "commenter" | "manual";

export type Watcher = {
  id: string;
  name: string;
  avatarUrl?: string | null;
  reason?: WatchReason;
  /** Pre-formatted expiry label (temporary watches, F7). */
  expiryLabel?: string;
};

type WatcherListProps = {
  watchers?: Watcher[];
  onAdd?: () => void;
  onRemove?: (id: string) => void;
  disabled?: boolean;
  className?: string;
};

/** Watchers with avatars, add/remove and a watch-reason lozenge (Wave 0). */
function WatcherList({ watchers = [], onAdd, onRemove, disabled, className }: WatcherListProps) {
  const t = useTranslations("sharedUi.watcher");
  const tr = useTranslations("sharedUi.watchReason");
  const tc = useTranslations("common");

  if (watchers.length === 0) {
    return (
      <div data-slot="watcher-list" className={cn("flex flex-col items-start gap-2", className)}>
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
        {onAdd ? (
          <Button type="button" variant="secondary" size="sm" disabled={disabled} onClick={onAdd}>
            <Plus className="size-4" /> {t("add")}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div data-slot="watcher-list" className={cn("flex flex-col gap-1", className)}>
      <ul className="flex flex-col gap-1">
        {watchers.map((watcher) => (
          <li key={watcher.id} className="flex h-8 items-center gap-2 px-1 text-sm">
            <PersonLink id={watcher.id} className="flex min-w-0 flex-1 items-center gap-2">
              <UserAvatar id={watcher.id} name={watcher.name} src={watcher.avatarUrl} className="size-6 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{watcher.name}</span>
            </PersonLink>
            {watcher.reason ? <Lozenge className="shrink-0">{tr(watcher.reason)}</Lozenge> : null}
            {watcher.expiryLabel ? (
              <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">{watcher.expiryLabel}</span>
            ) : null}
            {onRemove ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={disabled}
                aria-label={tc("removeNamed", { name: watcher.name })}
                onClick={() => onRemove(watcher.id)}
              >
                <X className="size-4" />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {onAdd ? (
        <div>
          <Button type="button" variant="secondary" size="sm" disabled={disabled} onClick={onAdd}>
            <Plus className="size-4" /> {t("add")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export type { WatcherListProps };
export { WatcherList };
