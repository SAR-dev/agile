"use client";

import { useTranslations } from "next-intl";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type Transition = {
  from: string;
  to: string;
  /** Optional required-now field name for this transition (shown as cell text). */
  requiredField?: string;
};

type TransitionMatrixProps = {
  /** Status keys in grid order; labels are resolved by the caller via `labelFor` when provided. */
  statuses?: string[];
  labelFor?: (status: string) => string;
  transitions?: Transition[];
  onToggle?: (from: string, to: string, allowed: boolean) => void;
  disabled?: boolean;
  className?: string;
};

/** Status × status grid of allowed transitions (Wave 0), following the notification-settings-matrix pattern. */
function TransitionMatrix({ statuses = [], labelFor, transitions = [], onToggle, disabled, className }: TransitionMatrixProps) {
  const t = useTranslations("sharedUi.transition");
  const label = (status: string) => labelFor?.(status) ?? status;
  const allowed = new Set(transitions.map((transition) => `${transition.from}→${transition.to}`));
  const requiredFor = new Map(transitions.map((transition) => [`${transition.from}→${transition.to}`, transition.requiredField]));

  if (statuses.length === 0) {
    return (
      <p data-slot="transition-matrix" className={cn("text-sm text-muted-foreground", className)}>
        {t("empty")}
      </p>
    );
  }

  return (
    <div data-slot="transition-matrix" className={cn("overflow-x-auto rounded-lg border border-border bg-card", className)}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>
              <span className="sr-only">{t("from")}</span>
            </TableHead>
            {statuses.map((to) => (
              <TableHead key={to} className="text-center">
                {label(to)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {statuses.map((from) => (
            <TableRow key={from}>
              <TableHead scope="row" className="font-medium text-foreground normal-case">
                {label(from)}
              </TableHead>
              {statuses.map((to) => {
                const key = `${from}→${to}`;
                const isSelf = from === to;
                const required = requiredFor.get(key);
                return (
                  <TableCell key={to} className="text-center">
                    {isSelf ? (
                      <span aria-hidden="true" className="text-muted-foreground">
                        —
                      </span>
                    ) : (
                      <span className="inline-flex flex-col items-center gap-0.5">
                        <Checkbox
                          checked={allowed.has(key)}
                          disabled={disabled}
                          aria-label={t("cellAria", { from: label(from), to: label(to) })}
                          onCheckedChange={(checked) => onToggle?.(from, to, checked === true)}
                        />
                        {required ? <span className="max-w-24 truncate text-[11px] text-muted-foreground">{required}</span> : null}
                      </span>
                    )}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export type { TransitionMatrixProps };
export { TransitionMatrix };
