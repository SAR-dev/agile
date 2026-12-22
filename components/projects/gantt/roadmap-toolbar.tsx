"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MultiSelect, type MultiSelectOption } from "@/components/ui/multi-select";
import { hasRoadmapFilters, type RoadmapFilters } from "./roadmap-filters";

export type FilterOptions = Record<"epic" | "type" | "status" | "assignee", MultiSelectOption[]>;

type Props = { filters: RoadmapFilters; options: FilterOptions; onChange: (filters: RoadmapFilters) => void };

export function RoadmapToolbar({ filters, options, onChange }: Props) {
  const t = useTranslations("roadmap");
  const labels = { epic: t("filterEpic"), type: t("filterType"), status: t("filterStatus"), assignee: t("filterAssignee") };
  return (
    <div className="flex flex-wrap items-start gap-2">
      <Input
        type="search"
        value={filters.q}
        onChange={(event) => onChange({ ...filters, q: event.target.value })}
        aria-label={t("searchWork")}
        placeholder={t("searchWork")}
        className="h-8 w-52 text-xs"
      />
      {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
        <MultiSelect
          key={key}
          ariaLabel={labels[key]}
          placeholder={labels[key]}
          options={options[key]}
          values={filters[key]}
          onValuesChange={(values) => onChange({ ...filters, [key]: values })}
        />
      ))}
      {hasRoadmapFilters(filters) ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ q: "", epic: [], type: [], status: [], assignee: [] })}>
          {t("clearFilters")}
        </Button>
      ) : null}
    </div>
  );
}
