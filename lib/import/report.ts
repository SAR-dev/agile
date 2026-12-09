/** Import report: machine-readable JSON plus a short human summary. */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ImportCounts, ImportReport, ImportWarning } from "./types";
import type { UserSummary } from "./users";

export function createReport(input: { source: ImportReport["source"]; workspace: string; dryRun: boolean; now?: Date }): ImportReport {
  return {
    source: input.source,
    workspace: input.workspace,
    dryRun: input.dryRun,
    startedAt: (input.now ?? new Date()).toISOString(),
    counts: {},
    warnings: [],
    errors: [],
  };
}

/** Writes `import-report-<timestamp>.json` and returns its path. */
export async function writeReport(dir: string, report: ImportReport): Promise<string> {
  await mkdir(dir, { recursive: true });
  const stamp = report.startedAt.replace(/[:.]/g, "-");
  const file = path.join(dir, `import-report-${stamp}.json`);
  await writeFile(file, `${JSON.stringify(report, null, 2)}\n`);
  return file;
}

export function formatPlan(plan: { counts: ImportCounts; warnings: ImportWarning[]; users: UserSummary }): string {
  const counts = Object.entries(plan.counts)
    .map(([key, value]) => `  ${key}: ${value}`)
    .join("\n");
  const warnings = plan.warnings
    .map((warning) => `  [${warning.code}] ${warning.message}${warning.item ? ` (${warning.item})` : ""}`)
    .join("\n");
  return [
    "Planned import",
    counts,
    `  users: ${plan.users.total} (${plan.users.matched} matched, ${plan.users.unmatched} unmatched, ${plan.users.missingEmail} without email)`,
    plan.warnings.length ? `Warnings (${plan.warnings.length}):\n${warnings}` : "No warnings.",
  ].join("\n");
}
