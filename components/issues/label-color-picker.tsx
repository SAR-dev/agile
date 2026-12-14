"use client";

import { useTranslations } from "next-intl";
import { Label } from "@/components/ui/label";
/** Fixed palette of Warm Paper tokens a label colour may pick from (Wave 0); canonical list lives with the stored-colour data. */
import { LABEL_COLORS, type LabelColor } from "@/lib/projects/constants";
import { cn } from "@/lib/utils";

export { LABEL_COLORS, type LabelColor };

const LABEL_COLOR_CLASS: Record<LabelColor, { swatch: string; chip: string }> = {
  neutral: { swatch: "bg-secondary", chip: "bg-secondary text-neutral-strong" },
  teal: { swatch: "bg-primary-subtle", chip: "bg-primary-subtle text-primary-strong" },
  blue: { swatch: "bg-status-progress-bg", chip: "bg-status-progress-bg text-status-progress-fg" },
  green: { swatch: "bg-status-done-bg", chip: "bg-status-done-bg text-status-done-fg" },
  amber: { swatch: "bg-panel-note-bg", chip: "bg-panel-note-bg text-panel-note-fg" },
  red: { swatch: "bg-danger-subtle", chip: "bg-danger-subtle text-danger-strong" },
  purple: { swatch: "bg-avatar-6", chip: "bg-avatar-6 text-foreground" },
};

/** Coloured label chip rendering the token chosen in LabelColorPicker. */
function LabelChip({ label, color = "neutral", className }: { label: string; color?: LabelColor; className?: string }) {
  return (
    <span
      data-slot="label-chip"
      className={cn(
        "inline-flex h-[18px] items-center gap-1 rounded-full px-2 text-[11px] leading-none font-medium whitespace-nowrap",
        LABEL_COLOR_CLASS[color].chip,
        className,
      )}
    >
      <span className="min-w-0 truncate">{label}</span>
    </span>
  );
}

type LabelColorPickerProps = {
  value?: LabelColor;
  onChange?: (color: LabelColor) => void;
  disabled?: boolean;
  id?: string;
  className?: string;
};

/** Swatch picker over the fixed token palette (Wave 0). Keyboard: swatches are real buttons. */
function LabelColorPicker({ value = "neutral", onChange, disabled, id, className }: LabelColorPickerProps) {
  const t = useTranslations("sharedUi.labelColor");
  return (
    <div data-slot="label-color-picker" className={cn("flex flex-col gap-1.5", className)}>
      <Label id={id}>{t("label")}</Label>
      <fieldset aria-labelledby={id} className="m-0 flex min-w-0 items-center gap-1.5 border-0 p-0">
        {LABEL_COLORS.map((color) => {
          const selected = color === value;
          return (
            <button
              key={color}
              type="button"
              aria-pressed={selected}
              aria-label={t(color)}
              title={t(color)}
              disabled={disabled}
              onClick={() => onChange?.(color)}
              className={cn(
                "flex size-7 items-center justify-center rounded-lg border border-border outline-none transition-colors hover:border-border-strong focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50",
                LABEL_COLOR_CLASS[color].swatch,
                selected && "border-primary ring-2 ring-ring/30",
              )}
            >
              <span aria-hidden="true" className={cn("size-2 rounded-full bg-foreground/60", selected ? "opacity-100" : "opacity-0")} />
            </button>
          );
        })}
      </fieldset>
    </div>
  );
}

export type { LabelColorPickerProps };
export { LabelChip, LabelColorPicker };
