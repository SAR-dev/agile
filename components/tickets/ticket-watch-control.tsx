"use client";

import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { setTicketWatcherAction, toggleWatcherAction } from "@/app/actions/tickets";
import type { TicketPerson } from "@/components/tickets/pickers/types";
import { useTicketRefresh } from "@/components/tickets/ticket-refresh";
import { WatchButton } from "@/components/tickets/watch-button";
import { type Watcher, WatcherList } from "@/components/tickets/watcher-list";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** Eye and watcher count; the popover holds your own watch toggle and the list of watchers. */
export function TicketWatchControl({
  workspaceId,
  ticketKey,
  initialWatching,
  initialWatchers,
  people,
  viewerId,
  compact = false,
}: {
  workspaceId: string;
  ticketKey: string;
  initialWatching: boolean;
  initialWatchers: Watcher[];
  people: TicketPerson[];
  viewerId: string;
  /** Docked panel: icon-only Watch toggle, no watcher count or watcher list. */
  compact?: boolean;
}) {
  const t = useTranslations("tickets");
  const terr = useTranslations("errors");
  const refresh = useTicketRefresh();
  const [watching, setWatching] = React.useState(initialWatching);
  const [watchers, setWatchers] = React.useState(initialWatchers);
  const [busy, setBusy] = React.useState(false);
  // A ref, so a second click in the same tick as the first is ignored too.
  const saving = React.useRef(false);
  React.useEffect(() => setWatching(initialWatching), [initialWatching]);
  React.useEffect(() => setWatchers(initialWatchers), [initialWatchers]);

  const setWatcher = async (userId: string, next: boolean) => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    const previous = { watching, watchers };
    const person = people.find((entry) => entry.id === userId);
    if (userId === viewerId) setWatching(next);
    setWatchers(
      next
        ? person
          ? [...watchers, { id: person.id, name: person.name, avatarUrl: person.avatarUrl ?? null, reason: "manual" }]
          : watchers
        : watchers.filter((watcher) => watcher.id !== userId),
    );
    const undo = () => {
      setWatching(previous.watching);
      setWatchers(previous.watchers);
    };
    try {
      // Your own toggle has its own action; adding or removing someone else needs the other one.
      if (userId === viewerId) {
        const result = await toggleWatcherAction({ workspaceId, key: ticketKey });
        if (!result.ok) {
          undo();
          toast.error(result.error.message);
          return;
        }
        toast.success(next ? t("watchingTicket") : t("stoppedWatching"));
      } else {
        const result = await setTicketWatcherAction({ workspaceId, key: ticketKey, userId, watching: next });
        if (!result.ok) {
          undo();
          toast.error(result.error.message);
          return;
        }
        setWatchers(result.data.watchers);
      }
      refresh();
    } catch {
      undo();
      toast.error(terr("unexpected"));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  if (compact) {
    const label = watching ? t("watching") : t("watch");
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        title={label}
        aria-pressed={watching}
        disabled={busy}
        className={cn(watching && "bg-primary-subtle text-primary-strong")}
        onClick={() => void setWatcher(viewerId, !watching)}
      >
        {watching ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
      </Button>
    );
  }

  const label = `${t("watchers")}: ${watchers.length}`;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={label}
          title={label}
          className={cn("gap-1.5 px-2", watching && "bg-primary-subtle text-primary-strong")}
        >
          <Eye className="size-4" />
          <span className="font-mono text-xs">{watchers.length}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-72 flex-col gap-1 p-1">
        <WatchButton
          watching={watching}
          count={watchers.length}
          disabled={busy}
          onToggle={(next) => void setWatcher(viewerId, next)}
          className="w-full justify-start"
        />
        <WatcherList people={people} watchers={watchers} busy={busy} onToggle={(userId, next) => void setWatcher(userId, next)} />
      </PopoverContent>
    </Popover>
  );
}
