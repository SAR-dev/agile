"use client";

import { useTranslations } from "next-intl";
import { type ActiveFilter, FilterField, FilterSheet, type FilterValues } from "@/components/ui/filter-sheet";
import { Input } from "@/components/ui/input";
import { MultiSelect } from "@/components/ui/multi-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle-group";
import { isTicketToggleOn, TICKET_SHEET_TOGGLES, ticketSheetDraft } from "@/lib/tickets/filter-model";
import type { ArchivableOption, FilterOptionSources } from "./ticket-filter-chips";

/** Radix Select cannot use an empty string for "no choice". */
const ANY = "__any";
const CHIP = "h-7 px-2.5 text-xs";
const SPRINT_ORDER = ["active", "planned", "completed"];
const PRIORITIES = ["highest", "high", "medium", "low", "lowest"] as const;

type Option = { id: string; name: string };
const byName = (a: Option, b: Option) => a.name.localeCompare(b.name);

/**
 * The ticket list's filter sheet: quick toggles, then one field per common filter. Values
 * merge into the page's params, so a saved view keeps the filters this sheet does not show.
 */
export function TicketsFilterSheet({
  params,
  active,
  sources,
  onApply,
}: {
  params: Record<string, string>;
  /** The page's chips, so the button's count matches them. */
  active: ActiveFilter[];
  sources: FilterOptionSources;
  onApply: (draft: FilterValues) => void;
}) {
  const t = useTranslations("ticketsPage");
  const ti = useTranslations("tickets");
  const tf = useTranslations("filters");
  const te = useTranslations("enums");

  /** Archived values are offered only while one is applied. */
  const offered = (rows: ArchivableOption[], applied: string | undefined) => rows.filter((row) => !row.archived || row.id === applied);
  // Deactivated people are offered only while one is applied.
  const people = sources.people.filter((person) => !person.deactivated || person.id === params.assignee).sort(byName);
  if (
    params.assignee &&
    params.assignee !== "me" &&
    params.assignee !== "unassigned" &&
    !people.some((person) => person.id === params.assignee)
  ) {
    people.push({ id: params.assignee, name: tf("formerMember") });
  }
  const selects: { param: string; label: string; options: Option[] }[] = [
    {
      param: "assignee",
      label: t("columnAssignee"),
      options: [{ id: "me", name: tf("me") }, { id: "unassigned", name: tf("unassigned") }, ...people],
    },
    { param: "status", label: t("columnStatus"), options: offered(sources.statuses, params.status) },
    { param: "type", label: t("columnType"), options: offered(sources.types, params.type) },
    {
      param: "sprint",
      label: t("columnSprint"),
      options: [...sources.sprints].sort((a, b) => SPRINT_ORDER.indexOf(a.state ?? "") - SPRINT_ORDER.indexOf(b.state ?? "")),
    },
    { param: "release", label: ti("release"), options: offered(sources.releases, params.release) },
    { param: "component", label: ti("component"), options: sources.components },
  ];
  const priorityOptions = PRIORITIES.map((value) => ({ value, label: te(`priority.${value}`) }));
  const labelOptions = [...sources.labels].sort(byName).map((label) => ({ value: label.id, label: label.name }));

  const select = (param: string, draft: FilterValues, set: (key: string, value: string) => void) => {
    const field = selects.find((item) => item.param === param);
    if (!field || (field.options.length === 0 && !params[param])) return null;
    const id = `tickets-filter-${param}`;
    return (
      <FilterField id={id} label={field.label}>
        <Select
          value={field.options.some((option) => option.id === draft[param]) ? draft[param] : ANY}
          onValueChange={(value) => set(param, value === ANY ? "" : value)}
        >
          <SelectTrigger id={id} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>{tf("any")}</SelectItem>
            {field.options.map((option) => (
              <SelectItem key={option.id} value={option.id}>
                {option.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterField>
    );
  };

  return (
    <FilterSheet
      className={CHIP}
      active={active}
      initial={ticketSheetDraft(params)}
      onApply={onApply}
      error={(draft) => (draft.dueFrom && draft.dueTo && draft.dueFrom > draft.dueTo ? tf("dueRange") : null)}
    >
      {(draft, set) => (
        <>
          <div className="flex flex-wrap gap-2">
            {TICKET_SHEET_TOGGLES.map((toggle) => (
              <Toggle
                key={toggle.id}
                pressed={isTicketToggleOn(draft, toggle.id)}
                onPressedChange={(on) => set(toggle.param, on ? toggle.value : "")}
                className={CHIP}
              >
                {t(toggle.labelKey)}
              </Toggle>
            ))}
          </div>
          {select("assignee", draft, set)}
          {select("status", draft, set)}
          {select("type", draft, set)}
          <FilterField label={t("columnPriority")}>
            <MultiSelect
              ariaLabel={t("columnPriority")}
              options={priorityOptions}
              values={draft.priorities?.split(",").filter(Boolean) ?? []}
              onValuesChange={(values) => set("priorities", values.join(","))}
            />
          </FilterField>
          {select("sprint", draft, set)}
          {labelOptions.length > 0 || params.label ? (
            <FilterField label={t("columnLabels")}>
              <MultiSelect
                ariaLabel={t("columnLabels")}
                options={labelOptions}
                values={draft.label?.split(",").filter(Boolean) ?? []}
                onValuesChange={(values) => set("label", values.join(","))}
              />
            </FilterField>
          ) : null}
          {select("release", draft, set)}
          {select("component", draft, set)}
          {(["dueFrom", "dueTo"] as const).map((param) => (
            <FilterField key={param} id={`tickets-filter-${param}`} label={tf(param)}>
              <Input
                id={`tickets-filter-${param}`}
                type="date"
                value={draft[param] ?? ""}
                onChange={(event) => set(param, event.target.value)}
              />
            </FilterField>
          ))}
        </>
      )}
    </FilterSheet>
  );
}
