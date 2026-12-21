"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

export type WatchReason = "reporter" | "assignee" | "mentioned" | "commenter" | "manual";

export type WatcherPersonOption = { id: string; name: string; avatarUrl?: string | null };

export type Watcher = WatcherPersonOption & {
  reason?: WatchReason;
  /** Pre-formatted expiry label (temporary watches, F7). */
  expiryLabel?: string;
};

type WatcherListProps = {
  /** Everyone who can be added. Current watchers are listed even when they are not in here. */
  people: WatcherPersonOption[];
  watchers: Watcher[];
  onToggle: (id: string, watching: boolean) => void;
  /** A save is running: the list is dimmed and picks are ignored. */
  busy?: boolean;
  className?: string;
};

/**
 * One searchable list of people, ticked when they watch. The watchers at the
 * time of mounting come first and rows keep their place while ticks change, so
 * mount it when the popover opens.
 */
function WatcherList({ people, watchers, onToggle, busy, className }: WatcherListProps) {
  const t = useTranslations("sharedUi.watcher");
  const tr = useTranslations("sharedUi.watchReason");
  const tc = useTranslations("common");
  const [query, setQuery] = React.useState("");
  const [initialWatchers] = React.useState(watchers);

  // A map keeps the first position of each id: initial watchers, other people, then watchers added elsewhere.
  const rows = new Map<string, WatcherPersonOption>();
  for (const person of [...initialWatchers, ...people, ...watchers]) if (!rows.has(person.id)) rows.set(person.id, person);
  const watching = new Map(watchers.map((watcher) => [watcher.id, watcher]));
  const needle = query.trim().toLowerCase();
  const matches = [...rows.values()].filter((person) => person.name.toLowerCase().includes(needle));

  return (
    // Filtering is done above: cmdk's own filter would re-order the rows.
    <Command data-slot="watcher-list" shouldFilter={false} className={cn("h-auto", className)}>
      <CommandInput value={query} onValueChange={setQuery} placeholder={t("search")} aria-label={t("search")} wrapperClassName="h-9 px-2" />
      <CommandList
        aria-busy={busy || undefined}
        className={cn("max-h-[min(20rem,calc(var(--radix-popover-content-available-height,100vh)-3rem))]", busy && "opacity-50")}
        // Keeps focus in the search box after a click, so arrow keys and Enter keep working.
        onMouseDown={(event) => event.preventDefault()}
      >
        <CommandEmpty>{tc("noResultsFound")}</CommandEmpty>
        <CommandGroup>
          {matches.map((person) => {
            const watcher = watching.get(person.id);
            return (
              <CommandItem
                key={person.id}
                value={person.id}
                onSelect={() => {
                  if (!busy) onToggle(person.id, !watcher);
                }}
              >
                <Check className={cn(watcher ? "opacity-100" : "opacity-0")} aria-hidden="true" />
                <UserAvatar id={person.id} name={person.name} src={person.avatarUrl} className="size-6 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{person.name}</span>
                {watcher ? <span className="sr-only">{t("watching")}</span> : null}
                {watcher?.reason ? <Lozenge className="shrink-0">{tr(watcher.reason)}</Lozenge> : null}
                {watcher?.expiryLabel ? (
                  <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">{watcher.expiryLabel}</span>
                ) : null}
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

export type { WatcherListProps };
export { WatcherList };
