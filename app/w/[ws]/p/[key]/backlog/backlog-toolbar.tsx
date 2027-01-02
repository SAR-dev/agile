"use client";

import { useTranslations } from "next-intl";
import { SavedViewMenu } from "@/components/tickets/saved-view-menu";
import { ActiveFilterChips, FilterField, FilterSheet, type FilterValues } from "@/components/ui/filter-sheet";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle-group";
import type { BacklogFilters, SavedView } from "./backlog-types";

type Props = {
  filters: BacklogFilters;
  people: { id: string; name: string; deactivated?: boolean }[];
  labelOptions: { id: string; name: string }[];
  epicOptions: { value: string; label: string }[];
  savedViews: SavedView[];
  activeViewId: string | undefined;
  deletingViewId: string | null;
  onFiltersChange: (patch: Partial<BacklogFilters>) => void;
  onSelectView: (id: string) => void;
  onSaveCurrent: () => void;
  onDeleteView: (id: string) => void;
};

/** Radix Select cannot use an empty string for "no choice". */
const ANY = "__any";
const TYPES = ["story", "task", "bug", "epic"] as const;
const TYPE_KEY = {
  story: "ticketType.story",
  task: "ticketType.task",
  bug: "ticketType.bug",
  epic: "ticketType.epic",
} as const;
const CHIP = "h-7 px-2.5 text-xs";

/** Search and the saved views stay inline; assignee, label, type, epic, mine and blocked are one filter sheet. */
export function BacklogToolbar({
  filters,
  people,
  labelOptions,
  epicOptions,
  savedViews,
  activeViewId,
  deletingViewId,
  onFiltersChange,
  onSelectView,
  onSaveCurrent,
  onDeleteView,
}: Props) {
  const t = useTranslations("backlog");
  const tf = useTranslations("filters");
  const tn = useTranslations("nav");
  const te = useTranslations("enums");
  const assigneeName = people.find((person) => person.id === filters.assigneeId)?.name;
  const typeName = (type: string) => (type in TYPE_KEY ? te(TYPE_KEY[type as keyof typeof TYPE_KEY]) : type);
  const epicName = epicOptions.find((option) => option.value === filters.epic)?.label ?? filters.epic;
  const active = [
    ...(filters.assigneeId ? [{ key: "assignee", label: tf("chipAssignee", { name: assigneeName ?? filters.assigneeId }) }] : []),
    ...(filters.label ? [{ key: "label", label: tf("chipLabel", { name: filters.label }) }] : []),
    ...(filters.type ? [{ key: "type", label: tf("chipType", { name: typeName(filters.type) }) }] : []),
    ...(filters.epic ? [{ key: "epic", label: tf("chipEpic", { name: epicName }) }] : []),
    ...(filters.mine ? [{ key: "mine", label: tf("chipMine") }] : []),
    ...(filters.blocked ? [{ key: "blocked", label: tf("chipBlocked") }] : []),
  ];
  const initial: FilterValues = {
    assignee: filters.assigneeId,
    label: filters.label,
    type: filters.type,
    epic: filters.epic,
    mine: filters.mine ? "1" : "",
    blocked: filters.blocked ? "1" : "",
  };
  const clearAll = () => onFiltersChange({ assigneeId: "", label: "", type: "", epic: "", mine: false, blocked: false });
  const remove = (key: string) => {
    if (key === "assignee") onFiltersChange({ assigneeId: "" });
    else if (key === "label") onFiltersChange({ label: "" });
    else if (key === "type") onFiltersChange({ type: "" });
    else if (key === "epic") onFiltersChange({ epic: "" });
    else if (key === "mine") onFiltersChange({ mine: false });
    else if (key === "blocked") onFiltersChange({ blocked: false });
  };

  return (
    <div data-slot="backlog-toolbar" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={t("filterTickets")}
          placeholder={t("filterTickets")}
          value={filters.q}
          onChange={(event) => onFiltersChange({ q: event.target.value })}
          className="h-7 w-48 text-xs"
        />
        <FilterSheet
          className={CHIP}
          active={active}
          initial={initial}
          onApply={(draft) =>
            onFiltersChange({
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
              <FilterField id="backlog-filter-assignee" label={t("anyAssignee")}>
                <Select value={draft.assignee || ANY} onValueChange={(value) => set("assignee", value === ANY ? "" : value)}>
                  <SelectTrigger id="backlog-filter-assignee" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY}>{t("anyAssignee")}</SelectItem>
                    {people
                      .filter((person) => !person.deactivated || person.id === draft.assignee)
                      .map((person) => (
                        <SelectItem key={person.id} value={person.id}>
                          {person.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </FilterField>
              <FilterField id="backlog-filter-label" label={t("anyLabel")}>
                <Select value={draft.label || ANY} onValueChange={(value) => set("label", value === ANY ? "" : value)}>
                  <SelectTrigger id="backlog-filter-label" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY}>{t("anyLabel")}</SelectItem>
                    {labelOptions.map((label) => (
                      <SelectItem key={label.id} value={label.name}>
                        {label.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FilterField>
              <FilterField id="backlog-filter-type" label={t("anyType")}>
                <Select value={draft.type || ANY} onValueChange={(value) => set("type", value === ANY ? "" : value)}>
                  <SelectTrigger id="backlog-filter-type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY}>{t("anyType")}</SelectItem>
                    {TYPES.map((type) => (
                      <SelectItem key={type} value={type}>
                        {te(`ticketType.${type}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FilterField>
              <FilterField id="backlog-filter-epic" label={tn("epics")}>
                <Select value={draft.epic || ANY} onValueChange={(value) => set("epic", value === ANY ? "" : value)}>
                  <SelectTrigger id="backlog-filter-epic" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY}>{t("allEpics")}</SelectItem>
                    {epicOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FilterField>
              <div className="flex flex-wrap gap-2">
                <Toggle pressed={draft.mine === "1"} onPressedChange={(mine) => set("mine", mine ? "1" : "")} className={CHIP}>
                  {t("myTickets")}
                </Toggle>
                <Toggle pressed={draft.blocked === "1"} onPressedChange={(blocked) => set("blocked", blocked ? "1" : "")} className={CHIP}>
                  {t("blocked")}
                </Toggle>
              </div>
            </>
          )}
        </FilterSheet>
        <div className="flex-1" />
        <SavedViewMenu
          views={savedViews}
          activeId={activeViewId}
          disabled={deletingViewId !== null}
          onSelect={onSelectView}
          onSaveCurrent={onSaveCurrent}
          onDelete={onDeleteView}
        />
      </div>
      <ActiveFilterChips active={active} onRemove={remove} onClear={clearAll} />
    </div>
  );
}
