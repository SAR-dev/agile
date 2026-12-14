import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export type RowTone = "overdue" | "due-soon" | "unassigned" | "blocked" | "none";

const ROW_TONE_CLASS: Record<RowTone, string> = {
  overdue: "border-l-2 border-l-destructive bg-danger-subtle/40",
  "due-soon": "border-l-2 border-l-panel-note-fg bg-panel-note-bg/50",
  unassigned: "border-l-2 border-l-border-strong bg-muted/60",
  blocked: "border-l-2 border-l-neutral-strong bg-secondary/70",
  none: "",
};

const ROW_TONE_SWATCH: Record<Exclude<RowTone, "none">, string> = {
  overdue: "bg-danger-subtle",
  "due-soon": "bg-panel-note-bg",
  unassigned: "bg-muted",
  blocked: "bg-secondary",
};

/** Class for a table row / card in a given tone (token classes only, never colour alone in UI copy). */
function rowToneClass(tone: RowTone): string {
  return ROW_TONE_CLASS[tone];
}

const TONES: Exclude<RowTone, "none">[] = ["overdue", "due-soon", "unassigned", "blocked"];

/** Legend for the row-tone highlights above (Wave 0). */
function RowToneLegend({ tones = TONES, className }: { tones?: Exclude<RowTone, "none">[]; className?: string }) {
  const t = useTranslations("sharedUi.rowTone");
  const label = (tone: Exclude<RowTone, "none">) =>
    tone === "overdue" ? t("overdue") : tone === "due-soon" ? t("dueSoon") : tone === "unassigned" ? t("unassigned") : t("blocked");
  return (
    <div data-slot="row-tone-legend" className={cn("flex flex-wrap items-center gap-3 text-xs text-muted-foreground", className)}>
      <span className="font-semibold">{t("legend")}</span>
      {tones.map((tone) => (
        <span key={tone} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={cn("size-2.5 rounded-sm border border-border", ROW_TONE_SWATCH[tone])} />
          {label(tone)}
        </span>
      ))}
    </div>
  );
}

export { RowToneLegend, rowToneClass };
