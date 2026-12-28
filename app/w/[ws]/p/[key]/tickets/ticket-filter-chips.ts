"use client";

import { useTranslations } from "next-intl";
import type { FilterChip } from "@/components/tickets/filter-bar";
import { coerceFieldValue } from "@/lib/search/query";
import { activeChipsFromParams, chipTarget, isFilterDate, isFilterId, TICKET_SHEET_TOGGLES } from "@/lib/tickets/filter-model";

type Named = { id: string; name: string };
/** `id` is what the URL param carries: a key for statuses and types, an id otherwise. */
export type ArchivableOption = Named & { archived: boolean };

export type FilterSources = {
  statuses: ArchivableOption[];
  types: ArchivableOption[];
  releases: ArchivableOption[];
  /** Key of the `parent` param's ticket, resolved by the page. */
  parentKey: string | null;
};

export type FilterOptionSources = FilterSources & {
  people: (Named & { deactivated?: boolean })[];
  sprints: (Named & { state?: string })[];
  labels: Named[];
  components: Named[];
  fields: { id: string; label: string; kind: string }[];
};

/** The applied filters as named chips. A value that no longer exists gets no chip. */
export function useTicketFilterChips(params: Record<string, string>, sources: FilterOptionSources): FilterChip[] {
  const t = useTranslations("filters");
  const tp = useTranslations("ticketsPage");
  const te = useTranslations("enums");
  const nameIn = (rows: Named[], id: string) => rows.find((row) => row.id === id)?.name;
  const named = (key: "chipStatus" | "chipType" | "chipSprint" | "chipLabel" | "chipRelease" | "chipComponent", name?: string) =>
    name ? t(key, { name }) : null;
  const dated = (key: "chipDueFrom" | "chipDueTo" | "chipDueBefore", date: string) => (isFilterDate(date) ? t(key, { date }) : null);
  const priorityNames = (value: string) =>
    value
      .split(",")
      .filter((item) => te.has(`priority.${item}`))
      .map((item) => te(`priority.${item}`))
      .join(", ");

  const label = (param: string, value: string): string | null => {
    switch (param) {
      case "assignee": {
        if (value === "unassigned") return t("chipAssignee", { name: t("unassigned") });
        if (!isFilterId(value)) return null;
        return t("chipAssignee", { name: nameIn(sources.people, value) ?? t("formerMember") });
      }
      case "status":
        return named("chipStatus", nameIn(sources.statuses, value));
      case "type":
        return named("chipType", nameIn(sources.types, value));
      case "sprint":
        return named("chipSprint", nameIn(sources.sprints, value));
      case "label":
        return named("chipLabel", nameIn(sources.labels, value));
      case "release":
        return named("chipRelease", nameIn(sources.releases, value));
      case "component":
        return named("chipComponent", nameIn(sources.components, value));
      case "dueFrom":
        return dated("chipDueFrom", value);
      case "dueTo":
        return dated("chipDueTo", value);
      case "dueBefore":
        return dated("chipDueBefore", value);
      case "due":
        return value === "none" ? t("chipNoDue") : null;
      case "parent":
        return sources.parentKey ? t("chipParent", { name: sources.parentKey }) : null;
      case "category": {
        if (value !== "todo" && value !== "doing" && value !== "done") return null;
        const names = { todo: "categoryTodo", doing: "categoryDoing", done: "categoryDone" } as const;
        return t("chipStatusCategory", { name: t(names[value]) });
      }
      case "priorities": {
        const names = priorityNames(value);
        return names ? t("chipPriority", { name: names }) : null;
      }
      default: {
        const field = sources.fields.find((row) => `cf_${row.id}` === param);
        if (!field || !coerceFieldValue(field.kind, value).ok) return null;
        let shown: string | undefined = value;
        if (field.kind === "checkbox") shown = t(value.trim() === "true" ? "yes" : "no");
        if (field.kind === "user") shown = nameIn(sources.people, value) ?? t("formerMember");
        return t("chipField", { field: field.label, value: shown });
      }
    }
  };

  return activeChipsFromParams(params).flatMap((id) => {
    const toggle = TICKET_SHEET_TOGGLES.find((item) => item.id === id);
    if (toggle) {
      // A wider priority list than the toggle's is named in full.
      const wider = id === "high" && !["high", "high,highest", "highest,high"].includes(params.priorities ?? "");
      const text = wider ? t("chipPriority", { name: priorityNames(params.priorities ?? "") }) : tp(toggle.labelKey);
      return [{ id, label: text, active: true }];
    }
    const target = chipTarget(id);
    const text = target ? label(target.param, target.value) : null;
    return text ? [{ id, label: text, active: true }] : [];
  });
}
