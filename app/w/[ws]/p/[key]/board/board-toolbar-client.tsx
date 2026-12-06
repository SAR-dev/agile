"use client";

import { Check, Search } from "lucide-react";
import { UserAvatar } from "@/components/ui/avatar";
import { AvatarGroup } from "@/components/ui/avatar-group";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Toggle, ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Person } from "@/lib/mock/types";

export type BoardFilters = {
  query: string;
  assigneeId: string;
  label: string;
  type: string;
  epic: string;
  mine: boolean;
  blocked: boolean;
  groupBy: string;
};

type Props = {
  filters: BoardFilters;
  people: Person[];
  labels: { id: string; name: string }[];
  epics: string[];
  currentUserId: string;
  onChange: (patch: Partial<BoardFilters>) => void;
};

const TYPES = ["story", "task", "bug", "epic"];

/** Quick-filter row for the board: text, people, labels, type, epic, toggles and grouping. */
export function BoardToolbar({ filters, people, labels, epics, currentUserId, onChange }: Props) {
  return (
    <div data-slot="board-toolbar" className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
      <div className="relative w-48">
        <Search className="absolute top-2 left-2.5 size-4 text-muted-foreground" aria-hidden="true" />
        <Input
          aria-label="Filter issues"
          placeholder="Filter issues"
          value={filters.query}
          onChange={(event) => onChange({ query: event.target.value })}
          className="pl-8"
        />
      </div>

      <div className="flex items-center gap-2 rounded-full border border-border px-2 py-0.5">
        <span className="text-xs text-muted-foreground">Assignee</span>
        <AvatarGroup users={people.slice(0, 4).map((person) => ({ id: person.id, name: person.name }))} />
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="secondary" size="sm">
            {people.find((person) => person.id === filters.assigneeId)?.name ?? "Any"}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>Assignee</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => onChange({ assigneeId: "" })}>
            Anyone {filters.assigneeId === "" ? <Check className="ml-auto size-4" /> : null}
          </DropdownMenuItem>
          {people.map((person) => (
            <DropdownMenuItem key={person.id} onSelect={() => onChange({ assigneeId: person.id })}>
              <UserAvatar id={person.id} name={person.name} className="size-5" />
              {person.name}
              {filters.assigneeId === person.id ? <Check className="ml-auto size-4" /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="secondary" size="sm">
            Label: {filters.label || "Any"}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>Label</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => onChange({ label: "" })}>
            Any label {filters.label === "" ? <Check className="ml-auto size-4" /> : null}
          </DropdownMenuItem>
          {labels.map((label) => (
            <DropdownMenuItem key={label.id} onSelect={() => onChange({ label: label.name })}>
              {label.name}
              {filters.label === label.name ? <Check className="ml-auto size-4" /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="secondary" size="sm">
            Type: {filters.type || "Any"}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>Issue type</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => onChange({ type: "" })}>
            Any type {filters.type === "" ? <Check className="ml-auto size-4" /> : null}
          </DropdownMenuItem>
          {TYPES.map((type) => (
            <DropdownMenuItem key={type} onSelect={() => onChange({ type })}>
              <span className="capitalize">{type}</span>
              {filters.type === type ? <Check className="ml-auto size-4" /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="secondary" size="sm">
            Epic: {filters.epic || "Any"}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>Epic</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => onChange({ epic: "" })}>
            Any epic {filters.epic === "" ? <Check className="ml-auto size-4" /> : null}
          </DropdownMenuItem>
          {epics.map((epic) => (
            <DropdownMenuItem key={epic} onSelect={() => onChange({ epic })}>
              <span className="truncate">{epic}</span>
              {filters.epic === epic ? <Check className="ml-auto size-4" /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <Toggle pressed={filters.mine} onPressedChange={(mine) => onChange({ mine })} aria-label="My issues">
        My issues
      </Toggle>
      <Toggle pressed={filters.blocked} onPressedChange={(blocked) => onChange({ blocked })} aria-label="Blocked issues">
        Blocked
      </Toggle>
      {filters.assigneeId === currentUserId ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ assigneeId: "" })}>
          Clear assignee
        </Button>
      ) : null}

      <div className="flex-1" />
      <span className="text-xs text-muted-foreground">Group by</span>
      <ToggleGroup
        type="single"
        value={filters.groupBy}
        onValueChange={(value) => onChange({ groupBy: value || "none" })}
        aria-label="Group board cards"
      >
        <ToggleGroupItem value="none">None</ToggleGroupItem>
        <ToggleGroupItem value="assignee">Assignee</ToggleGroupItem>
        <ToggleGroupItem value="epic">Epic</ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}
