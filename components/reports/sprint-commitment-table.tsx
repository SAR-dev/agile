"use client";

import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/ui/empty-state";
import { Lozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SprintCommitmentRow } from "@/lib/reports/analytics";

const SAMPLE: SprintCommitmentRow[] = [
  {
    sprintId: "s1",
    projectKey: "ENG",
    sprintName: "Sprint 12",
    state: "completed",
    planned: 8,
    added: 2,
    removed: 1,
    completed: 7,
    carriedOver: 2,
    plannedPoints: 24,
    completedPoints: 21,
  },
  {
    sprintId: "s2",
    projectKey: "ENG",
    sprintName: "Sprint 13",
    state: "active",
    planned: 6,
    added: 1,
    removed: 0,
    completed: 2,
    carriedOver: 0,
    plannedPoints: 18,
    completedPoints: 5,
  },
];

/** Planned vs added/removed/completed/carried-over per recent sprint. */
function SprintCommitmentTable({ rows = SAMPLE }: { rows?: SprintCommitmentRow[] }) {
  const t = useTranslations("reports");
  if (rows.length === 0) return <EmptyState title={t("sprintCommitmentEmpty")} />;
  return (
    <Table data-slot="sprint-commitment-table">
      <TableHeader>
        <TableRow>
          <TableHead>{t("sprintColumn")}</TableHead>
          <TableHead>{t("stateColumn")}</TableHead>
          <TableHead className="text-right">{t("plannedColumn")}</TableHead>
          <TableHead className="text-right">{t("addedColumn")}</TableHead>
          <TableHead className="text-right">{t("removedColumn")}</TableHead>
          <TableHead className="text-right">{t("completedColumn")}</TableHead>
          <TableHead className="text-right">{t("carriedOverColumn")}</TableHead>
          <TableHead className="text-right">{t("pointsColumn")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.sprintId}>
            <TableCell className="font-medium">
              {row.projectKey} · {row.sprintName}
            </TableCell>
            <TableCell>
              <Lozenge tone={row.state === "active" ? "progress" : "done"}>
                {row.state === "active" ? t("activeState") : t("completedState")}
              </Lozenge>
            </TableCell>
            <TableCell className="text-right tabular-nums">{row.planned}</TableCell>
            <TableCell className="text-right tabular-nums">{row.added}</TableCell>
            <TableCell className="text-right tabular-nums">{row.removed}</TableCell>
            <TableCell className="text-right tabular-nums">{row.completed}</TableCell>
            <TableCell className="text-right tabular-nums">{row.carriedOver}</TableCell>
            <TableCell className="text-right tabular-nums">
              {row.completedPoints}/{row.plannedPoints}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export { SprintCommitmentTable };
