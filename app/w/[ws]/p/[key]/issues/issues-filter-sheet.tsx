"use client";

import { useTranslations } from "next-intl";
import { FilterField, FilterSheet, type FilterValues } from "@/components/ui/filter-sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle-group";

/** Radix Select cannot use an empty string for "no choice". */
const ANY = "__any";
const CHIP = "h-7 px-2.5 text-xs";

/**
 * The issue list's filter sheet, step 6: the chips the toolbar already had
 * (open, mine, watching, blocked, high priority, bugs, one release, one
 * component). Values merge into the page's params, so a saved view keeps the
 * filters this sheet does not show.
 */
export function IssuesFilterSheet({
  params,
  releases,
  components,
  onApply,
}: {
  params: Record<string, string>;
  releases: { id: string; name: string }[];
  components: { id: string; name: string }[];
  onApply: (draft: FilterValues) => void;
}) {
  const t = useTranslations("issuesPage");
  const ti = useTranslations("issues");

  const flags: [string, string][] = [
    ["open", t("chipOpen")],
    ["mine", t("chipMine")],
    ["watching", t("chipWatching")],
    ["blocked", t("chipBlocked")],
    ["high", t("chipHigh")],
    ["bug", t("chipBugs")],
  ];
  const activeKeys = [
    ...(params.open === "1" ? ["open"] : []),
    ...(params.assignee === "me" ? ["mine"] : []),
    ...(params.watching === "1" ? ["watching"] : []),
    ...(params.blocked === "1" ? ["blocked"] : []),
    ...(params.priorities?.includes("high") ? ["high"] : []),
    ...(params.type === "bug" ? ["bug"] : []),
    ...(params.release ? [`release:${params.release}`] : []),
    ...(params.component ? [`component:${params.component}`] : []),
  ];
  const initial: FilterValues = {
    open: params.open === "1" ? "1" : "",
    mine: params.assignee === "me" ? "1" : "",
    watching: params.watching === "1" ? "1" : "",
    blocked: params.blocked === "1" ? "1" : "",
    high: params.priorities?.includes("high") ? "1" : "",
    bug: params.type === "bug" ? "1" : "",
    release: params.release ?? "",
    component: params.component ?? "",
  };

  return (
    <FilterSheet active={activeKeys.map((key) => ({ key, label: key }))} initial={initial} onApply={onApply}>
      {(draft, set) => (
        <>
          <div className="flex flex-wrap gap-2">
            {flags.map(([key, label]) => (
              <Toggle key={key} pressed={draft[key] === "1"} onPressedChange={(on) => set(key, on ? "1" : "")} className={CHIP}>
                {label}
              </Toggle>
            ))}
          </div>
          <FilterField id="issues-filter-release" label={ti("release")}>
            <Select value={draft.release || ANY} onValueChange={(value) => set("release", value === ANY ? "" : value)}>
              <SelectTrigger id="issues-filter-release" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>{ti("release")}</SelectItem>
                {releases.map((release) => (
                  <SelectItem key={release.id} value={release.id}>
                    {release.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
          <FilterField id="issues-filter-component" label={ti("component")}>
            <Select value={draft.component || ANY} onValueChange={(value) => set("component", value === ANY ? "" : value)}>
              <SelectTrigger id="issues-filter-component" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>{ti("component")}</SelectItem>
                {components.map((component) => (
                  <SelectItem key={component.id} value={component.id}>
                    {component.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
        </>
      )}
    </FilterSheet>
  );
}
