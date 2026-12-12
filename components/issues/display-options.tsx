"use client";

import { Settings2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type DisplayOption = { value: string; label: string };

export type DisplayOptionsValue = {
  sort: string;
  group: string;
  columns: string[];
  cardFields: string[];
};

type DisplayOptionsProps = {
  value: DisplayOptionsValue;
  onChange?: (value: DisplayOptionsValue) => void;
  sortOptions?: DisplayOption[];
  groupOptions?: DisplayOption[];
  columnOptions?: DisplayOption[];
  cardFieldOptions?: DisplayOption[];
  disabled?: boolean;
  className?: string;
};

function ToggleList({
  idPrefix,
  options,
  selected,
  onToggle,
  disabled,
}: {
  idPrefix: string;
  options: DisplayOption[];
  selected: string[];
  onToggle: (value: string, checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      {options.map((option) => {
        const checkboxId = `${idPrefix}-${option.value}`;
        return (
          <span key={option.value} className="flex items-center gap-2">
            <Checkbox
              id={checkboxId}
              checked={selected.includes(option.value)}
              disabled={disabled}
              onCheckedChange={(checked) => onToggle(option.value, checked === true)}
            />
            <Label htmlFor={checkboxId} className="font-normal">
              {option.label}
            </Label>
          </span>
        );
      })}
    </div>
  );
}

/** Popover for sort, group, visible columns and card fields (Wave 0). */
function DisplayOptions({
  value,
  onChange,
  sortOptions = [],
  groupOptions = [],
  columnOptions = [],
  cardFieldOptions = [],
  disabled,
  className,
}: DisplayOptionsProps) {
  const t = useTranslations("wave0.display");
  const set = (patch: Partial<DisplayOptionsValue>) => onChange?.({ ...value, ...patch });
  const toggleIn = (key: "columns" | "cardFields") => (option: string, checked: boolean) =>
    set({ [key]: checked ? [...value[key], option] : value[key].filter((entry) => entry !== option) });

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="secondary" size="sm" disabled={disabled} className={className}>
          <Settings2 className="size-4" /> {t("trigger")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <p className="px-1 pb-2 text-sm font-semibold">{t("title")}</p>
        <div className="flex max-h-[60dvh] flex-col gap-3 overflow-y-auto">
          {sortOptions.length > 0 ? (
            <div className="grid gap-1.5">
              <Label>{t("sort")}</Label>
              <Select value={value.sort} onValueChange={(sort) => set({ sort })} disabled={disabled}>
                <SelectTrigger aria-label={t("sort")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {sortOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          {groupOptions.length > 0 ? (
            <div className="grid gap-1.5">
              <Label>{t("group")}</Label>
              <Select value={value.group} onValueChange={(group) => set({ group })} disabled={disabled}>
                <SelectTrigger aria-label={t("group")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("none")}</SelectItem>
                  {groupOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          {columnOptions.length > 0 ? (
            <div className="grid gap-1.5">
              <Label>{t("columns")}</Label>
              <ToggleList
                idPrefix="display-columns"
                options={columnOptions}
                selected={value.columns}
                onToggle={toggleIn("columns")}
                disabled={disabled}
              />
            </div>
          ) : null}
          {cardFieldOptions.length > 0 ? (
            <div className="grid gap-1.5">
              <Label>{t("cardFields")}</Label>
              <ToggleList
                idPrefix="display-card-fields"
                options={cardFieldOptions}
                selected={value.cardFields}
                onToggle={toggleIn("cardFields")}
                disabled={disabled}
              />
            </div>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export type { DisplayOptionsProps };
export { DisplayOptions };
