"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { ActiveFilterChips, FilterField, FilterSheet, type MultiFilterValues } from "@/components/ui/filter-sheet";
import { Input } from "@/components/ui/input";
import { MultiSelect, type MultiSelectOption } from "@/components/ui/multi-select";
import { Toggle, ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip } from "@/components/ui/tooltip";

export type BoardPerson = { id: string; name: string; avatarUrl?: string | null; deactivated?: boolean };

export type BoardFilters = {
  scope: "active" | "backlog" | "all";
  query: string;
  assigneeIds: string[];
  labels: string[];
  types: string[];
  epics: string[];
  mine: boolean;
  blocked: boolean;
  groupBy: string;
};

type Props = {
  filters: BoardFilters;
  people: BoardPerson[];
  labels: { id: string; name: string }[];
  ticketTypes: { key: string; name: string }[];
  epics: string[];
  onChange: (patch: Partial<BoardFilters>) => void;
};

/** Matches `Button size="sm"` so every control in the toolbar is 28px with 12px text. */
const CHIP = "h-7 px-2.5 text-xs";

const TYPE_KEY = {
  story: "ticketType.story",
  task: "ticketType.task",
  bug: "ticketType.bug",
  epic: "ticketType.epic",
} as const;

type ListKey = "assignee" | "label" | "type" | "epic";

const FIELD = { assignee: "assigneeIds", label: "labels", type: "types", epic: "epics" } as const;

const list = (value: string | string[] | undefined): string[] => (Array.isArray(value) ? value : []);

/** Keeps a selected value listed (and removable) when the loaded data no longer offers it. */
function withSelected(options: MultiSelectOption[], selected: string[], label: (value: string) => string): MultiSelectOption[] {
  const missing = selected.filter((value) => !options.some((option) => option.value === value));
  return [...options, ...missing.map((value) => ({ value, label: label(value) }))];
}

/** Quick-filter row for the board: search and grouping stay inline, every other filter is one sheet. */
export function BoardToolbar({ filters, people, labels, ticketTypes, epics, onChange }: Props) {
  const t = useTranslations("boardPage");
  const ti = useTranslations("tickets");
  const te = useTranslations("enums");
  const typeName = (type: string) =>
    type in TYPE_KEY
      ? te(TYPE_KEY[type as keyof typeof TYPE_KEY])
      : (ticketTypes.find((item) => item.key === type)?.name ?? type.replace(/-/g, " "));
  const personName = (id: string) => people.find((person) => person.id === id)?.name ?? id;

  const avatarChip = ({ value, label }: MultiSelectOption) => (
    <Tooltip label={label}>
      <span
        role="img"
        aria-label={label}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard users open the name tooltip by focusing the avatar
        tabIndex={0}
        className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <UserAvatar
          id={value}
          name={label}
          src={people.find((person) => person.id === value)?.avatarUrl}
          className="size-5"
          nativeTitle={false}
        />
      </span>
    </Tooltip>
  );

  const chips = (key: ListKey, values: string[], label: (value: string) => string) =>
    values.map((value) => ({ key: `${key}:${value}`, label: label(value) }));
  const active = [
    ...chips("assignee", filters.assigneeIds, (id) => t("assigneeWith", { name: personName(id) })),
    ...chips("label", filters.labels, (label) => t("labelWith", { label })),
    ...chips("type", filters.types, (type) => t("typeWith", { type: typeName(type) })),
    ...chips("epic", filters.epics, (epic) => t("epicWith", { epic })),
    ...(filters.mine ? [{ key: "mine", label: t("myTickets") }] : []),
    ...(filters.blocked ? [{ key: "blocked", label: t("blocked") }] : []),
  ];
  const initial: MultiFilterValues = {
    assignee: filters.assigneeIds,
    label: filters.labels,
    type: filters.types,
    epic: filters.epics,
    mine: filters.mine ? "1" : "",
    blocked: filters.blocked ? "1" : "",
  };
  const clearAll = () => onChange({ assigneeIds: [], labels: [], types: [], epics: [], mine: false, blocked: false });
  const remove = (key: string) => {
    if (key === "mine") return onChange({ mine: false });
    if (key === "blocked") return onChange({ blocked: false });
    const colon = key.indexOf(":");
    const field = FIELD[key.slice(0, colon) as ListKey];
    onChange({ [field]: filters[field].filter((value) => value !== key.slice(colon + 1)) });
  };

  const fields: {
    key: ListKey;
    label: string;
    placeholder: string;
    options: MultiSelectOption[];
    name: (value: string) => string;
  }[] = [
    {
      key: "assignee",
      label: ti("assignee"),
      placeholder: t("anyone"),
      // A selected deactivated person comes back through `withSelected`, so the filter stays removable.
      options: people.filter((person) => !person.deactivated).map((person) => ({ value: person.id, label: person.name })),
      name: personName,
    },
    {
      key: "label",
      label: t("label"),
      placeholder: t("anyLabel"),
      options: labels.map((label) => ({ value: label.name, label: label.name })),
      name: (value) => value,
    },
    {
      key: "type",
      label: t("ticketType"),
      placeholder: t("anyType"),
      options: ticketTypes.map((type) => ({ value: type.key, label: typeName(type.key) })),
      name: typeName,
    },
    {
      key: "epic",
      label: te("ticketType.epic"),
      placeholder: t("anyEpic"),
      options: epics.map((epic) => ({ value: epic, label: epic })),
      name: (value) => value,
    },
  ];

  return (
    <div data-slot="board-toolbar" className="flex flex-col gap-2 border-b border-border pb-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-48">
          <Search className="absolute top-1.5 left-2.5 size-4 text-muted-foreground" aria-hidden="true" />
          <Input
            aria-label={t("filterTickets")}
            placeholder={t("filterTickets")}
            value={filters.query}
            onChange={(event) => onChange({ query: event.target.value })}
            className="h-7 pl-8 text-xs"
          />
        </div>

        <FilterSheet
          className={CHIP}
          active={active}
          initial={initial}
          onApply={(draft) =>
            onChange({
              assigneeIds: list(draft.assignee),
              labels: list(draft.label),
              types: list(draft.type),
              epics: list(draft.epic),
              mine: draft.mine === "1",
              blocked: draft.blocked === "1",
            })
          }
        >
          {(draft, set) => (
            <>
              {fields.map((field) => (
                <FilterField key={field.key} label={field.label}>
                  <MultiSelect
                    ariaLabel={field.label}
                    placeholder={field.placeholder}
                    options={withSelected(field.options, list(draft[field.key]), field.name)}
                    values={list(draft[field.key])}
                    renderSelected={field.key === "assignee" ? avatarChip : undefined}
                    onValuesChange={(values) => set(field.key, values)}
                  />
                </FilterField>
              ))}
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
              {te("ticketType.epic")}
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>
      <ActiveFilterChips active={active} onRemove={remove} onClear={clearAll} />
    </div>
  );
}
