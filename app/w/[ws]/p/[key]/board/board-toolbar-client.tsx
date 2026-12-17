"use client";

import { Check, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Toggle, ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export type BoardPerson = { id: string; name: string; avatarUrl?: string | null };

export type BoardFilters = {
  scope: "active" | "backlog" | "all";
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

const TYPES = ["story", "task", "bug", "epic"] as const;
/** Matches `Button size="sm"` so every chip in the toolbar is 28px with 12px text. */
const CHIP = "h-7 px-2.5 text-xs";

const TYPE_KEY = {
  story: "issueType.story",
  task: "issueType.task",
  bug: "issueType.bug",
  epic: "issueType.epic",
} as const;

/** Quick-filter row for the board: text, people, labels, type, epic, toggles and grouping. */
export function BoardToolbar({ filters, people, labels, epics, currentUserId, onChange }: Props) {
  const t = useTranslations("boardPage");
  const ti = useTranslations("issues");
  const te = useTranslations("enums");
  const selectedPerson = people.find((person) => person.id === filters.assigneeId);
  const typeLabel = filters.type
    ? filters.type in TYPE_KEY
      ? te(TYPE_KEY[filters.type as keyof typeof TYPE_KEY])
      : filters.type.replace(/-/g, " ")
    : t("any");
  return (
    <div data-slot="board-toolbar" className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
      <div className="relative w-48">
        <Search className="absolute top-1.5 left-2.5 size-4 text-muted-foreground" aria-hidden="true" />
        <Input
          aria-label={t("filterIssues")}
          placeholder={t("filterIssues")}
          value={filters.query}
          onChange={(event) => onChange({ query: event.target.value })}
          className="h-7 pl-8 text-xs"
        />
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="secondary" size="sm">
            {selectedPerson ? (
              <UserAvatar id={selectedPerson.id} name={selectedPerson.name} src={selectedPerson.avatarUrl} className="size-4" />
            ) : null}
            {t("assigneeWith", { name: selectedPerson?.name ?? t("any") })}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>{ti("assignee")}</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => onChange({ assigneeId: "" })}>
            {t("anyone")} {filters.assigneeId === "" ? <Check className="ml-auto size-4" /> : null}
          </DropdownMenuItem>
          {people.map((person) => (
            <DropdownMenuItem key={person.id} onSelect={() => onChange({ assigneeId: person.id })}>
              <UserAvatar id={person.id} name={person.name} src={person.avatarUrl} className="size-5" />
              {person.name}
              {filters.assigneeId === person.id ? <Check className="ml-auto size-4" /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="secondary" size="sm">
            {t("labelWith", { label: filters.label || t("any") })}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>{t("label")}</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => onChange({ label: "" })}>
            {t("anyLabel")} {filters.label === "" ? <Check className="ml-auto size-4" /> : null}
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
            {t("typeWith", { type: typeLabel })}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>{t("issueType")}</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => onChange({ type: "" })}>
            {t("anyType")} {filters.type === "" ? <Check className="ml-auto size-4" /> : null}
          </DropdownMenuItem>
          {TYPES.map((type) => (
            <DropdownMenuItem key={type} onSelect={() => onChange({ type })}>
              <span className="capitalize">{te(TYPE_KEY[type])}</span>
              {filters.type === type ? <Check className="ml-auto size-4" /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="secondary" size="sm">
            {t("epicWith", { epic: filters.epic || t("any") })}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>{te("issueType.epic")}</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => onChange({ epic: "" })}>
            {t("anyEpic")} {filters.epic === "" ? <Check className="ml-auto size-4" /> : null}
          </DropdownMenuItem>
          {epics.map((epic) => (
            <DropdownMenuItem key={epic} onSelect={() => onChange({ epic })}>
              <span className="truncate">{epic}</span>
              {filters.epic === epic ? <Check className="ml-auto size-4" /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <Toggle pressed={filters.mine} onPressedChange={(mine) => onChange({ mine })} aria-label={t("myIssues")} className={CHIP}>
        {t("myIssues")}
      </Toggle>
      <Toggle
        pressed={filters.blocked}
        onPressedChange={(blocked) => onChange({ blocked })}
        aria-label={t("blockedIssues")}
        className={CHIP}
      >
        {t("blocked")}
      </Toggle>
      {filters.assigneeId === currentUserId ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ assigneeId: "" })}>
          {t("clearAssignee")}
        </Button>
      ) : null}

      <div className="ml-auto flex items-center gap-2">
        <span className="text-xs text-muted-foreground">{t("groupBy")}</span>
        <ToggleGroup
          type="single"
          value={filters.groupBy}
          onValueChange={(value) => onChange({ groupBy: value || "none" })}
          aria-label={t("groupBoardCards")}
        >
          <ToggleGroupItem value="none" className={CHIP}>
            {t("none")}
          </ToggleGroupItem>
          <ToggleGroupItem value="assignee" className={CHIP}>
            {ti("assignee")}
          </ToggleGroupItem>
          <ToggleGroupItem value="epic" className={CHIP}>
            {te("issueType.epic")}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
    </div>
  );
}
