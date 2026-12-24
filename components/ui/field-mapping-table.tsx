"use client";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { unmappedMappings } from "@/lib/ticket-diff";
import { cn } from "@/lib/utils";

export type FieldMappingRow = {
  id: string;
  source: string;
  target?: string;
  required?: boolean;
};

/** A target option: a plain string is its own label (back-compat); objects carry a translated label. */
export type FieldMappingTargetOption = string | { value: string; label: string };

type FieldMappingTableProps = {
  mappings?: FieldMappingRow[];
  /**
   * Target field options offered in each row's picker; the row's own target is
   * always kept selectable. `target` values are the option values — plain
   * strings keep working with themselves as labels.
   */
  targetOptions?: FieldMappingTargetOption[];
  onChange?: (id: string, target: string) => void;
  /** Dry-run summary line shown under the table when supplied (e.g. from a dry run). */
  dryRunSummary?: string;
  disabled?: boolean;
  className?: string;
};

/** Source → target mapping with unmapped warnings and a dry-run summary (Wave 0). */
function FieldMappingTable({ mappings = [], targetOptions = [], onChange, dryRunSummary, disabled, className }: FieldMappingTableProps) {
  const t = useTranslations("sharedUi.fieldMapping");
  const unmapped = new Set(unmappedMappings(mappings));

  if (mappings.length === 0) {
    return (
      <p data-slot="field-mapping-table" className={cn("text-sm text-muted-foreground", className)}>
        {t("empty")}
      </p>
    );
  }

  return (
    <div data-slot="field-mapping-table" className={cn("flex flex-col gap-2", className)}>
      <Table containerClassName="rounded-lg border border-border bg-card">
        <TableHeader>
          <TableRow>
            <TableHead>{t("source")}</TableHead>
            <TableHead>{t("target")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {mappings.map((row) => {
            const isUnmapped = unmapped.has(row.id);
            const normalized = targetOptions.map((option) => (typeof option === "string" ? { value: option, label: option } : option));
            const options =
              row.target && !normalized.some((option) => option.value === row.target)
                ? [{ value: row.target, label: row.target }, ...normalized]
                : normalized;
            return (
              <TableRow key={row.id} className={cn(isUnmapped && "bg-panel-note-bg/40")}>
                <TableCell className="max-w-48 truncate">
                  <span className="flex items-center gap-1.5">
                    {isUnmapped ? (
                      <span role="img" aria-label={t("warning")} className="shrink-0 text-panel-note-fg">
                        <TriangleAlert className="size-4" />
                      </span>
                    ) : null}
                    <span className="truncate">
                      {row.source}
                      {row.required ? " *" : ""}
                    </span>
                  </span>
                </TableCell>
                <TableCell className="w-56">
                  <Select value={row.target || undefined} onValueChange={(target) => onChange?.(row.id, target)} disabled={disabled}>
                    <SelectTrigger aria-label={`${t("target")}: ${row.source}`} aria-invalid={isUnmapped} className="w-full">
                      <SelectValue placeholder={t("unmapped")} />
                    </SelectTrigger>
                    <SelectContent>
                      {options.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {isUnmapped ? (
                    <span className="mt-1 block text-xs text-panel-note-fg">
                      <span className="sr-only">{t("warning")}</span>
                      {t("unmapped")}
                    </span>
                  ) : null}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {dryRunSummary ? (
        <p className="rounded-md bg-muted px-2.5 py-2 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{t("dryRun")}: </span>
          {dryRunSummary}
        </p>
      ) : null}
    </div>
  );
}

export type { FieldMappingTableProps };
export { FieldMappingTable };
