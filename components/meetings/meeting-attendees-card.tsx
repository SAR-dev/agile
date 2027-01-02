"use client";

import { Check, Users, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { PersonLink } from "@/components/people/person-link";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { EmptyState } from "@/components/ui/empty-state";
import { Lozenge } from "@/components/ui/lozenge";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type AttendeeOption = { id: string; name: string; avatarUrl?: string | null };

type Props = {
  /** Everyone who can be added (workspace members). */
  members: AttendeeOption[];
  /** Ids of the people currently on the meeting; the card lists them in the order they were added. */
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  className?: string;
  /** A short warning per person id, shown beside their name. */
  notes?: Record<string, string>;
};

/** Case-insensitive name match; the item value is the id so two people with the same name stay distinct. */
function matchName(_value: string, search: string, keywords?: string[]): number {
  const needle = search.trim().toLowerCase();
  return (keywords ?? []).join(" ").toLowerCase().includes(needle) ? 1 : 0;
}

/**
 * Attendees as a card instead of chips in an input: a search box on top, the
 * people already added listed beneath it. Searching opens a result list where
 * a checkmark marks who is on the meeting; picking a result adds (or removes)
 * that person and the list stays open for the next name.
 */
export function MeetingAttendeesCard({ members, selectedIds, onChange, className, notes = {} }: Props) {
  const t = useTranslations("meetings");
  const tc = useTranslations("common");
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const anchorRef = React.useRef<HTMLDivElement>(null);

  const selected = selectedIds
    .map((id) => members.find((member) => member.id === id))
    .filter((member): member is AttendeeOption => member !== undefined);

  const toggle = (id: string) => {
    onChange(selectedIds.includes(id) ? selectedIds.filter((item) => item !== id) : [...selectedIds, id]);
    setQuery("");
  };

  return (
    <section
      aria-label={t("attendees")}
      data-slot="meeting-attendees-card"
      className={cn("flex flex-col gap-3 rounded-lg border border-border bg-card p-3", className)}
    >
      <div className="flex items-center gap-2">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("attendees")}</h3>
        <span className="text-xs text-muted-foreground" data-slot="attendee-count">
          {selected.length}
        </span>
      </div>

      <Command filter={matchName} className="overflow-visible rounded-none bg-transparent">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverAnchor asChild>
            <div ref={anchorRef}>
              <CommandInput
                value={query}
                onValueChange={(value) => {
                  setQuery(value);
                  setOpen(true);
                }}
                // Focus or a click on the box (also after Escape closed the list) opens it.
                onFocus={() => setOpen(true)}
                onClick={() => setOpen(true)}
                placeholder={t("attendeesSearch")}
                aria-label={t("attendeesSearch")}
                wrapperClassName="h-8 rounded-lg border border-border bg-card px-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/25"
                // Enter picks the highlighted person; it must never submit the surrounding form.
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.preventDefault();
                }}
              />
            </div>
          </PopoverAnchor>
          <PopoverContent
            className="w-[var(--radix-popover-trigger-width)] p-0"
            // Focus stays in the search box so typing continues after the list opens or closes.
            onOpenAutoFocus={(event) => event.preventDefault()}
            onCloseAutoFocus={(event) => event.preventDefault()}
            // A press inside the search box is not "outside": it must not close the list.
            onInteractOutside={(event) => {
              if (anchorRef.current?.contains(event.target as Node)) event.preventDefault();
            }}
          >
            <CommandList>
              <CommandEmpty>{tc("noResultsFound")}</CommandEmpty>
              <CommandGroup>
                {members.map((member) => (
                  <CommandItem key={member.id} value={member.id} keywords={[member.name]} onSelect={() => toggle(member.id)}>
                    <Check className={cn(selectedIds.includes(member.id) ? "opacity-100" : "opacity-0")} aria-hidden="true" />
                    <UserAvatar id={member.id} name={member.name} src={member.avatarUrl} className="size-5" />
                    <span className="truncate">{member.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </PopoverContent>
        </Popover>
      </Command>

      {selected.length === 0 ? (
        <EmptyState title={t("noAttendees")} icon={<Users aria-hidden="true" />} className="py-6" />
      ) : (
        <ul className="divide-y divide-border" data-slot="attendee-list">
          {selected.map((person) => (
            <li key={person.id} className="flex h-9 items-center gap-2">
              <PersonLink id={person.id} className="flex min-w-0 flex-1 items-center gap-2">
                <UserAvatar id={person.id} name={person.name} src={person.avatarUrl} className="size-6" />
                <span className="min-w-0 flex-1 truncate text-sm">{person.name}</span>
              </PersonLink>
              {notes[person.id] ? <Lozenge tone="progress">{notes[person.id]}</Lozenge> : null}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={tc("removeNamed", { name: person.name })}
                onClick={() => onChange(selectedIds.filter((id) => id !== person.id))}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
