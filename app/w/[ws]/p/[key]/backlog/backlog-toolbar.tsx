"use client";

import { useTranslations } from "next-intl";
import { SavedViewMenu } from "@/components/issues/saved-view-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle-group";
import type { BacklogFilters, SavedView } from "./backlog-types";

type Props = {
  filters: BacklogFilters;
  people: { id: string; name: string }[];
  labelOptions: { id: string; name: string }[];
  savedViews: SavedView[];
  activeViewId: string | undefined;
  deletingViewId: string | null;
  onFiltersChange: (patch: Partial<BacklogFilters>) => void;
  onSelectView: (id: string) => void;
  onSaveCurrent: () => void;
  onDeleteView: (id: string) => void;
};

/** Quick filters (text, assignee, label, type, mine, blocked) and the saved-view menu. */
export function BacklogToolbar({
  filters,
  people,
  labelOptions,
  savedViews,
  activeViewId,
  deletingViewId,
  onFiltersChange,
  onSelectView,
  onSaveCurrent,
  onDeleteView,
}: Props) {
  const t = useTranslations("backlog");
  const te = useTranslations("enums");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        aria-label={t("filterIssues")}
        placeholder={t("filterIssues")}
        value={filters.q}
        onChange={(event) => onFiltersChange({ q: event.target.value })}
        className="h-7 w-48 text-xs"
      />
      <Select
        value={filters.assigneeId || "__any"}
        onValueChange={(value) => onFiltersChange({ assigneeId: value === "__any" ? "" : value })}
      >
        <SelectTrigger aria-label={t("anyAssignee")} className="h-7 w-44 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__any">{t("anyAssignee")}</SelectItem>
          {people.map((person) => (
            <SelectItem key={person.id} value={person.id}>
              {person.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={filters.label || "__any"} onValueChange={(value) => onFiltersChange({ label: value === "__any" ? "" : value })}>
        <SelectTrigger aria-label={t("anyLabel")} className="h-7 w-40 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__any">{t("anyLabel")}</SelectItem>
          {labelOptions.map((label) => (
            <SelectItem key={label.id} value={label.name}>
              {label.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={filters.type || "__any"} onValueChange={(value) => onFiltersChange({ type: value === "__any" ? "" : value })}>
        <SelectTrigger aria-label={t("anyType")} className="h-7 w-36 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__any">{t("anyType")}</SelectItem>
          {(["story", "task", "bug", "epic"] as const).map((type) => (
            <SelectItem key={type} value={type}>
              {te(`issueType.${type}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Toggle
        pressed={filters.mine}
        onPressedChange={(mine) => onFiltersChange({ mine })}
        aria-label={t("myIssues")}
        className="h-7 px-2.5 text-xs"
      >
        {t("myIssues")}
      </Toggle>
      <Toggle
        pressed={filters.blocked}
        onPressedChange={(blocked) => onFiltersChange({ blocked })}
        aria-label={t("blocked")}
        className="h-7 px-2.5 text-xs"
      >
        {t("blocked")}
      </Toggle>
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
  );
}
