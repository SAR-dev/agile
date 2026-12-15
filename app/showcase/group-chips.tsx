"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { SHOWCASE_GROUPS, type ShowcaseGroupChoice } from "./groups";

/**
 * Single-select pill row that filters the showcase to one group (`rounded-full`, scrolls
 * sideways at 390px). `aria-pressed` marks the active chip; the row is a labelled fieldset.
 */
export function GroupChips({ value, onChange }: { value: ShowcaseGroupChoice; onChange: (next: ShowcaseGroupChoice) => void }) {
  const t = useTranslations("showcase");
  return (
    <fieldset aria-label={t("groupLabel")} className="m-0 mt-4 flex min-w-0 gap-1.5 overflow-x-auto border-0 p-0 pb-1">
      <Button
        type="button"
        size="sm"
        variant={value === "all" ? "subtle" : "secondary"}
        aria-pressed={value === "all"}
        className="shrink-0 rounded-full"
        onClick={() => onChange("all")}
      >
        {t("groupAll")}
      </Button>
      {SHOWCASE_GROUPS.map((group) => (
        <Button
          key={group.id}
          type="button"
          size="sm"
          variant={value === group.id ? "subtle" : "secondary"}
          aria-pressed={value === group.id}
          className="shrink-0 rounded-full"
          onClick={() => onChange(group.id)}
        >
          {t(group.labelKey)}
        </Button>
      ))}
    </fieldset>
  );
}
