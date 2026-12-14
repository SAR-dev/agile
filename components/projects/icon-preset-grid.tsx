"use client";

import { useTranslations } from "next-intl";
import { PRESET_ICONS } from "@/components/projects/project-icon";
import { Button } from "@/components/ui/button";
import { PROJECT_ICON_PRESETS, type ProjectIconPreset } from "@/lib/projects/icons";
import { cn } from "@/lib/utils";

export function IconPresetGrid({
  value,
  onSelect,
  disabled,
}: {
  value: ProjectIconPreset | null;
  onSelect: (preset: ProjectIconPreset) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("projectSettings");
  return (
    <fieldset aria-label={t("iconPresets")} className="flex flex-wrap gap-1">
      {PROJECT_ICON_PRESETS.map((preset) => {
        const Glyph = PRESET_ICONS[preset];
        return (
          <Button
            key={preset}
            type="button"
            variant="ghost"
            size="icon"
            disabled={disabled}
            aria-label={t(`iconNames.${preset}`)}
            title={t(`iconNames.${preset}`)}
            aria-pressed={value === preset}
            onClick={() => onSelect(preset)}
            className={cn(value === preset && "bg-primary-subtle text-primary-strong ring-2 ring-ring")}
          >
            <Glyph className="size-4" aria-hidden="true" />
          </Button>
        );
      })}
    </fieldset>
  );
}
