"use client";

import { Check, Search } from "lucide-react";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Toggle, ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export type BoardPerson = { id: string; name: string };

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
  people: BoardPerson[];
  labels: { id: string; name: string }[];
  epics: string[];
  currentUserId: string;
  onChange: (patch: Partial<BoardFilters>) => void;
};

const TYPES = ["story", "task", "bug", "epic"];
/** Matches `Button size="sm"` so every chip in the toolbar is 28px with 12px text. */
const CHIP = "h-7 px-2.5 text-xs";

/** Quick-filter row for the board: text, people, labels, type, epic, toggles and grouping. */
export function BoardToolbar({ filters, people, labels, epics, currentUserId, onChange }: Props) {
  const selectedPerson = people.find((person) => person.id === filters.assigneeId);
  return (
    <div data-slot="board-toolbar" className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
      <div className="relative w-48">
        <Search className="absolute top-1.5 left-2.5 size-4 text-muted-foreground" aria-hidden="true" />
        <Input
          aria-label="Filter issues"
          placeholder="Filter issues"
          value={filters.query}
          onChange={(event) => onChange({ query: event.target.value })}
          className="h-7 pl-8 text-xs"
        />
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="secondary" size="sm">
            {selectedPerson ? <UserAvatar id={selectedPerson.id} name={selectedPerson.name} className="size-4" /> : null}
            Assignee: {selectedPerson?.name ?? "Any"}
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

      <Toggle pressed={filters.mine} onPressedChange={(mine) => onChange({ mine })} aria-label="My issues" className={CHIP}>
        My issues
      </Toggle>
      <Toggle pressed={filters.blocked} onPressedChange={(blocked) => onChange({ blocked })} aria-label="Blocked issues" className={CHIP}>
        Blocked
      </Toggle>
      {filters.assigneeId === currentUserId ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ assigneeId: "" })}>
          Clear assignee
        </Button>
      ) : null}

      <div className="ml-auto flex items-center gap-2">
        <span className="text-xs text-muted-foreground">Group by</span>
        <ToggleGroup
          type="single"
          value={filters.groupBy}
          onValueChange={(value) => onChange({ groupBy: value || "none" })}
          aria-label="Group board cards"
        >
          <ToggleGroupItem value="none" className={CHIP}>
            None
          </ToggleGroupItem>
          <ToggleGroupItem value="assignee" className={CHIP}>
            Assignee
          </ToggleGroupItem>
          <ToggleGroupItem value="epic" className={CHIP}>
            Epic
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
    </div>
  );
}
