"use client";

import { useTranslations } from "next-intl";
import { PersonLink } from "@/components/people/person-link";
import { UserAvatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { WorkloadRow } from "@/lib/reports/analytics";
import { cn } from "@/lib/utils";

const SAMPLE: WorkloadRow[] = [
  { userId: "u-ana", name: "Ana Novak", open: 6, points: 21, overdue: 1, dueSoon: 2 },
  { userId: "u-rafi", name: "Rafi Sayed", open: 3, points: 8, overdue: 0, dueSoon: 1 },
  { userId: null, name: "Unassigned", open: 4, points: 10, overdue: 2, dueSoon: 0 },
];

/** Open work per person (unassigned last). For balancing load, not ranking people. */
function WorkloadTable({ rows = SAMPLE }: { rows?: WorkloadRow[] }) {
  const t = useTranslations("reports");
  if (rows.length === 0) return <EmptyState title={t("workloadEmpty")} />;
  return (
    <Table data-slot="workload-table">
      <TableHeader>
        <TableRow>
          <TableHead>{t("personColumn")}</TableHead>
          <TableHead className="text-right">{t("openColumn")}</TableHead>
          <TableHead className="text-right">{t("pointsColumn")}</TableHead>
          <TableHead className="text-right">{t("overdueColumn")}</TableHead>
          <TableHead className="text-right">{t("dueSoonColumn")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.userId ?? "unassigned"}>
            <TableCell>
              <span className="flex items-center gap-2 py-0.5">
                {row.userId ? (
                  <PersonLink id={row.userId ?? undefined} className="shrink-0">
                    <UserAvatar id={row.userId} name={row.name} src={row.avatarUrl} className="size-6" />
                  </PersonLink>
                ) : (
                  <span
                    className="flex size-6 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground"
                    aria-hidden="true"
                  >
                    —
                  </span>
                )}
                <span className="font-medium">{row.userId ? row.name : t("unassignedLabel")}</span>
              </span>
            </TableCell>
            <TableCell className="text-right tabular-nums">{row.open}</TableCell>
            <TableCell className="text-right tabular-nums">{row.points}</TableCell>
            <TableCell className={cn("text-right tabular-nums", row.overdue > 0 && "font-semibold text-priority-high")}>
              {row.overdue}
            </TableCell>
            <TableCell className="text-right tabular-nums">{row.dueSoon}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export { WorkloadTable };
