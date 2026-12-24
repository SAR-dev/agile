"use client";

import { Check, ChevronDown, Plus, Search, Tag } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { LabelChip, LabelColorPicker } from "@/components/tickets/label-color-picker";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DEFAULT_LABEL_COLOR, type LabelColor, resolveLabelColor } from "@/lib/projects/constants";
import { cn } from "@/lib/utils";
import type { PickerProps } from "./option-picker";
import type { LabelOption } from "./types";

export function LabelsPicker({
  labels = [],
  onCreate,
  plain = false,
  ...props
}: PickerProps<string[]> & {
  labels?: LabelOption[];
  /** Text-only labels: no colour choice, and the trigger is just the add button. */
  plain?: boolean;
  /** Return false to keep the typed query (create failed). */
  onCreate?: (name: string, color: LabelColor) => unknown;
}) {
  const t = useTranslations("tickets");
  const [internal, setInternal] = React.useState<string[]>(props.defaultValue ?? []);
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [newColor, setNewColor] = React.useState<LabelColor>(DEFAULT_LABEL_COLOR);
  const [creating, setCreating] = React.useState(false);
  React.useEffect(() => {
    if (!open) setQuery("");
  }, [open]);
  const current = props.value ?? internal;
  const currentNames = current.map((id) => labels.find((label) => label.id === id)?.name ?? id);
  const toggle = (id: string) => {
    const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
    if (props.value === undefined) setInternal(next);
    props.onValueChange?.(next);
  };
  const needle = query.trim();
  const visible = needle ? labels.filter((label) => label.name.toLowerCase().includes(needle.toLowerCase())) : labels;
  const exists = labels.some((label) => label.name.toLowerCase() === needle.toLowerCase());
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-slot="picker"
          aria-label={t("labelsAria", { value: currentNames.length ? currentNames.join(", ") : t("none") })}
          className={cn(
            "inline-flex h-8 max-w-full items-center justify-between gap-1 rounded-lg px-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30",
            props.className,
          )}
        >
          <span className="flex min-w-0 items-center gap-1 truncate">
            {current.slice(0, plain ? 0 : 2).map((id) => {
              const label = labels.find((entry) => entry.id === id);
              return <LabelChip key={id} label={label?.name ?? id} color={resolveLabelColor(label?.color)} />;
            })}
            {!plain && current.length > 2 ? <span className="text-xs text-muted-foreground">+{current.length - 2}</span> : null}
            {plain || current.length === 0 ? (
              <span className="flex items-center gap-1 text-muted-foreground">
                <Tag className="size-4" /> {t("addLabels")}
              </span>
            ) : null}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-1.5">
        <p className="px-1.5 pb-1 text-[11px] font-semibold uppercase text-muted-foreground">{t("labelsField")}</p>
        <div className="relative mb-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("searchLabelsPlaceholder")}
            aria-label={t("searchLabels")}
            className="h-7 pl-7 text-xs"
          />
        </div>
        {visible.length === 0 ? <p className="px-1.5 py-2 text-xs text-muted-foreground">{t("noMatches")}</p> : null}
        {visible.map((label) => (
          <button
            key={label.id}
            type="button"
            aria-pressed={current.includes(label.id)}
            onClick={() => toggle(label.id)}
            className="flex h-8 w-full items-center gap-2 rounded-md px-1.5 text-left text-sm outline-none hover:bg-accent"
          >
            <span className="flex size-4 items-center justify-center">
              {current.includes(label.id) ? <Check className="size-4 text-primary" /> : null}
            </span>
            <span className="truncate">{label.name}</span>
          </button>
        ))}
        {onCreate && needle && !exists ? (
          <fieldset disabled={creating} className="m-0 mt-1 flex min-w-0 flex-col gap-1.5 border-0 p-0">
            {plain ? null : <LabelColorPicker value={newColor} onChange={setNewColor} id="new-label-color" />}
            <button
              type="button"
              aria-busy={creating || undefined}
              onClick={async () => {
                if (creating) return;
                setCreating(true);
                try {
                  const created = await onCreate(needle, newColor);
                  if (created !== false) {
                    setQuery("");
                    setNewColor(DEFAULT_LABEL_COLOR);
                  }
                } finally {
                  setCreating(false);
                }
              }}
              className="flex h-8 w-full items-center gap-2 rounded-md border border-dashed border-border-strong px-1.5 text-left text-sm outline-none hover:bg-accent disabled:opacity-50"
            >
              <Plus className="size-4 text-muted-foreground" aria-hidden="true" />
              <span className="truncate">{t("createLabel", { name: needle })}</span>
            </button>
          </fieldset>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
