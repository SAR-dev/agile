"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { ActiveFilterChips, FilterField, FilterSheet, type FilterValues } from "@/components/ui/filter-sheet";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
  onChange: (patch: Partial<BoardFilters>) => void;
};

const TYPES = ["story", "task", "bug", "epic"] as const;
/** Matches `Button size="sm"` so every control in the toolbar is 28px with 12px text. */
const CHIP = "h-7 px-2.5 text-xs";
/** Radix Select cannot use an empty string for "no choice". */
const ALL = "__all__";

const TYPE_KEY = {
  story: "issueType.story",
  task: "issueType.task",
  bug: "issueType.bug",
  epic: "issueType.epic",
} as const;

/** Quick-filter row for the board: search and grouping stay inline, every other filter is one sheet. */
export function BoardToolbar({ filters, people, labels, epics, onChange }: Props) {
  const t = useTranslations("boardPage");
  const ti = useTranslations("issues");
  const te = useTranslations("enums");
  const typeName = (type: string) => (type in TYPE_KEY ? te(TYPE_KEY[type as keyof typeof TYPE_KEY]) : type.replace(/-/g, " "));
  const assigneeName = people.find((person) => person.id === filters.assigneeId)?.name;

  const active = [
    ...(filters.assigneeId ? [{ key: "assignee", label: t("assigneeWith", { name: assigneeName ?? filters.assigneeId }) }] : []),
    ...(filters.label ? [{ key: "label", label: t("labelWith", { label: filters.label }) }] : []),
    ...(filters.type ? [{ key: "type", label: t("typeWith", { type: typeName(filters.type) }) }] : []),
    ...(filters.epic ? [{ key: "epic", label: t("epicWith", { epic: filters.epic }) }] : []),
    ...(filters.mine ? [{ key: "mine", label: t("myIssues") }] : []),
    ...(filters.blocked ? [{ key: "blocked", label: t("blocked") }] : []),
  ];
  const initial: FilterValues = {
    assignee: filters.assigneeId,
    label: filters.label,
    type: filters.type,
    epic: filters.epic,
    mine: filters.mine ? "1" : "",
    blocked: filters.blocked ? "1" : "",
  };
  const clearAll = () => onChange({ assigneeId: "", label: "", type: "", epic: "", mine: false, blocked: false });
  const remove = (key: string) => {
    if (key === "assignee") onChange({ assigneeId: "" });
    else if (key === "label") onChange({ label: "" });
    else if (key === "type") onChange({ type: "" });
    else if (key === "epic") onChange({ epic: "" });
    else if (key === "mine") onChange({ mine: false });
    else if (key === "blocked") onChange({ blocked: false });
  };

  return (
    <div data-slot="board-toolbar" className="flex flex-col gap-2 border-b border-border pb-3">
      <div className="flex flex-wrap items-center gap-2">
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

        <FilterSheet
          active={active}
          initial={initial}
          onApply={(draft) =>
            onChange({
              assigneeId: draft.assignee ?? "",
              label: draft.label ?? "",
              type: draft.type ?? "",
              epic: draft.epic ?? "",
              mine: draft.mine === "1",
              blocked: draft.blocked === "1",
            })
          }
        >
          {(draft, set) => (
            <>
              <FilterField id="board-filter-assignee" label={ti("assignee")}>
                <Select value={draft.assignee || ALL} onValueChange={(value) => set("assignee", value === ALL ? "" : value)}>
                  <SelectTrigger id="board-filter-assignee" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>{t("anyone")}</SelectItem>
                    {people.map((person) => (
                      <SelectItem key={person.id} value={person.id}>
                        {person.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FilterField>
              <FilterField id="board-filter-label" label={t("label")}>
                <Select value={draft.label || ALL} onValueChange={(value) => set("label", value === ALL ? "" : value)}>
                  <SelectTrigger id="board-filter-label" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>{t("anyLabel")}</SelectItem>
                    {labels.map((label) => (
                      <SelectItem key={label.id} value={label.name}>
                        {label.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FilterField>
              <FilterField id="board-filter-type" label={t("issueType")}>
                <Select value={draft.type || ALL} onValueChange={(value) => set("type", value === ALL ? "" : value)}>
                  <SelectTrigger id="board-filter-type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>{t("anyType")}</SelectItem>
                    {TYPES.map((type) => (
                      <SelectItem key={type} value={type}>
                        {te(TYPE_KEY[type])}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FilterField>
              <FilterField id="board-filter-epic" label={te("issueType.epic")}>
                <Select value={draft.epic || ALL} onValueChange={(value) => set("epic", value === ALL ? "" : value)}>
                  <SelectTrigger id="board-filter-epic" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>{t("anyEpic")}</SelectItem>
                    {epics.map((epic) => (
                      <SelectItem key={epic} value={epic}>
                        {epic}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FilterField>
              <div className="flex flex-wrap gap-2">
                <Toggle pressed={draft.mine === "1"} onPressedChange={(mine) => set("mine", mine ? "1" : "")} className={CHIP}>
                  {t("myIssues")}
                </Toggle>
                <Toggle pressed={draft.blocked === "1"} onPressedChange={(blocked) => set("blocked", blocked ? "1" : "")} className={CHIP}>
                  {t("blocked")}
                </Toggle>
              </div>
            </>
          )}
        </FilterSheet>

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
      <ActiveFilterChips active={active} onRemove={remove} onClear={clearAll} />
    </div>
  );
}
