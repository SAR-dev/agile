"use client";

import { AtSign } from "lucide-react";
import * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { DEMO_PEOPLE, type IssuePerson } from "./pickers";

type MentionPopoverProps = {
  children: React.ReactNode;
  users?: IssuePerson[];
  onSelect?: (user: IssuePerson) => void;
  className?: string;
};

function handleFor(user: IssuePerson) {
  return `@${user.name.toLowerCase().replace(/\s+/g, ".")}`;
}

/** User search inserted into a comment or description. */
function MentionPopover({ children, users = DEMO_PEOPLE, onSelect, className }: MentionPopoverProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const term = query.trim().toLowerCase();
  const results = users.filter((user) => !term || user.name.toLowerCase().includes(term) || handleFor(user).includes(term));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent data-slot="mention-popover" align="start" className={cn("w-64 p-2", className)}>
        <div className="flex items-center gap-1.5 px-1 pb-2 text-xs font-semibold uppercase text-muted-foreground">
          <AtSign className="size-4" /> Mention someone
        </div>
        <Input aria-label="Search people" placeholder="Search people…" value={query} onChange={(event) => setQuery(event.target.value)} />
        <div data-slot="mention-results" role="listbox" aria-label="People" className="mt-1 flex flex-col">
          {results.length === 0 ? <p className="p-2 text-sm text-muted-foreground">No people found.</p> : null}
          {results.map((user) => (
            <button
              key={user.id}
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => {
                onSelect?.(user);
                setOpen(false);
                setQuery("");
              }}
              className="flex h-8 items-center gap-2 rounded-md px-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent"
            >
              <UserAvatar id={user.id} name={user.name} src={user.avatarUrl} className="size-5" />
              <span className="truncate font-medium">{user.name}</span>
              <span className="ml-auto truncate text-xs text-muted-foreground">{handleFor(user)}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export { MentionPopover };
