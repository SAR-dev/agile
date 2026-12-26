"use client";

import { AtSign } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** Minimal member shape needed for mentions; supplied by the page, never hardcoded. */
export type MentionMember = { id: string; name: string; email?: string; avatarUrl?: string | null };

type MentionPopoverProps = {
  children: React.ReactNode;
  members?: MentionMember[];
  onSelect?: (member: MentionMember) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  query?: string;
  onQueryChange?: (query: string) => void;
  className?: string;
};

function handleFor(member: MentionMember) {
  return `@${member.email ?? member.name.replace(/\s+/g, ".")}`;
}

/** Searchable workspace-member picker with keyboard selection, inserted at the caret by the composer. */
function MentionPopover({ children, members = [], onSelect, open, onOpenChange, query, onQueryChange, className }: MentionPopoverProps) {
  const t = useTranslations("tickets");
  const [internalOpen, setInternalOpen] = React.useState(false);
  const [internalQuery, setInternalQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const listboxId = React.useId().replace(/:/g, "");
  const optionId = (index: number) => `${listboxId}-option-${index}`;
  const isOpen = open ?? internalOpen;
  const term = (query ?? internalQuery).trim().toLowerCase();
  const results = members.filter(
    (member) =>
      !term ||
      member.name.toLowerCase().includes(term) ||
      (member.email ?? "").toLowerCase().includes(term) ||
      handleFor(member).toLowerCase().includes(term),
  );
  const setOpen = (next: boolean) => {
    if (open === undefined) setInternalOpen(next);
    onOpenChange?.(next);
    setActive(0);
  };
  const setQuery = (next: string) => {
    if (query === undefined) setInternalQuery(next);
    onQueryChange?.(next);
    setActive(0);
  };
  const choose = (member: MentionMember) => {
    onSelect?.(member);
    setOpen(false);
    setQuery("");
  };
  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (results.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => (index + 1) % results.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => (index - 1 + results.length) % results.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const member = results[active];
      if (member) choose(member);
    }
  };

  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent data-slot="mention-popover" align="start" className={cn("w-64 max-w-[calc(100vw-2rem)] p-2", className)}>
        <div className="flex items-center gap-1.5 px-1 pb-2 text-[11px] font-semibold tracking-wide uppercase text-muted-foreground">
          <AtSign className="size-4" /> {t("mentionSomeone")}
        </div>
        <Input
          aria-label={t("searchPeople")}
          placeholder={t("searchPeoplePlaceholder")}
          value={query ?? internalQuery}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-activedescendant={results[active] ? optionId(active) : undefined}
        />
        <div
          id={listboxId}
          data-slot="mention-results"
          role="listbox"
          aria-label={t("people")}
          className="mt-1 flex max-h-56 flex-col overflow-y-auto"
        >
          {results.length === 0 ? <p className="p-2 text-sm text-muted-foreground">{t("noPeopleFound")}</p> : null}
          {results.map((member, index) => (
            <button
              key={member.id}
              id={optionId(index)}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={index === active}
              onClick={() => choose(member)}
              onMouseEnter={() => setActive(index)}
              className={cn(
                "flex h-8 items-center gap-2 rounded-md px-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent",
                index === active && "bg-accent",
              )}
            >
              <UserAvatar id={member.id} name={member.name} src={member.avatarUrl} className="size-5" />
              <span className="truncate font-medium">{member.name}</span>
              <span className="ml-auto truncate text-xs text-muted-foreground">{handleFor(member)}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export { MentionPopover };
