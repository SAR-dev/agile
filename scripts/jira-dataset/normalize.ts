/**
 * Normalize the Kaggle "jira-dataset-public" CSV (GFG_FINAL.csv) into the Jira
 * "all fields" shape that lib/import/sources/jira-csv.ts expects.
 *
 *   node --conditions=react-server --import tsx scripts/jira-dataset/normalize.ts
 *
 * Reads  data/jira-dataset/GFG_FINAL.csv  (gitignored; see download-dataset.py)
 * Writes scripts/jira-dataset/import.csv — the prepared dataset, committed to
 * the repo (small: 1,000 unique rows). Re-run this and commit the output to
 * refresh the prepared dataset.
 *
 * Dataset quirks handled here:
 * - Jira Cloud header names ("Issue key", "Issue Type") vs the importer's
 *   names ("ticket key", "ticket type")
 * - Every ticket appears in 49 identical rows (only "Last Viewed" differs,
 *   which the importer ignores) → keep the first row per ticket key
 * - Multi-value fields live in repeated columns (Labels ×N, Affects Version/s ×N,
 *   issue-link columns ×N). The importer keeps only one column per name, and it
 *   splits "labels" on whitespace/";" — so the repeated Labels columns are
 *   merged into a single column joined with "; ". All other repeated columns
 *   are dropped (not imported).
 * - Anonymized hex user ids, historical dates and flattened descriptions are
 *   curated by curate.ts into readable demo data (short keys, named people,
 *   balanced statuses/types/priorities, recent dates, paragraph breaks).
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCsv } from "../../lib/import/csv";
import { curateRows } from "./curate";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA_DIR = path.join(ROOT, "data", "jira-dataset");
const SRC = path.join(DATA_DIR, "GFG_FINAL.csv");
const OUT = path.join(ROOT, "scripts", "jira-dataset", "import.csv");

/** Source column name (lower-cased) → importer column name. Unlisted = dropped. */
const RENAME: Record<string, string> = {
  "issue key": "ticket key",
  summary: "summary",
  "issue type": "ticket type",
  status: "status",
  priority: "priority",
  assignee: "assignee",
  reporter: "reporter",
  created: "created",
  updated: "updated",
  description: "description",
};
/** Repeated in the source; merged into one importer "labels" column. */
const LABELS = "labels";

/** Quote a CSV field when it contains a comma, quote, or newline. */
function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

async function main() {
  const text = await readFile(SRC, "utf8");
  const [rawHeader = [], ...rows] = parseCsv(text);
  const header = rawHeader.map((name, index) => (index === 0 ? name.replace(/^﻿/, "").trim() : name.trim()));

  // Output layout follows first-seen source order; repeated columns collapse.
  const outColumns: string[] = [];
  const sourceIndexes: number[][] = []; // outColumns[i] → source column indices
  const labelIndexes: number[] = [];
  header.forEach((name, index) => {
    if (name.toLowerCase() === LABELS) {
      labelIndexes.push(index);
      return;
    }
    const target = RENAME[name.toLowerCase()];
    if (!target || outColumns.includes(target)) return;
    outColumns.push(target);
    sourceIndexes.push([index]);
  });
  if (labelIndexes.length > 0) {
    outColumns.push("labels");
    sourceIndexes.push(labelIndexes);
  }
  if (!outColumns.includes("ticket key")) {
    throw new Error(`No ticket-key column in ${path.relative(ROOT, SRC)}; header starts: ${header.slice(0, 8).join(", ")}`);
  }

  const keyIndex = sourceIndexes[outColumns.indexOf("ticket key")][0];
  const seen = new Set<string>();
  const out: string[][] = [outColumns];
  let duplicates = 0;
  let keyless = 0;
  for (const cells of rows) {
    const key = (cells[keyIndex] ?? "").trim();
    if (!key) {
      keyless += 1;
      continue;
    }
    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }
    seen.add(key);
    out.push(
      sourceIndexes.map((indexes) =>
        indexes.length > 1
          ? indexes
              .map((index) => (cells[index] ?? "").trim())
              .filter(Boolean)
              .join("; ")
          : (cells[indexes[0]] ?? "").trim(),
      ),
    );
  }

  const curated = curateRows(outColumns, out.slice(1));
  const body = [outColumns, ...curated].map((row) => row.map(csvCell).join(",")).join("\n");
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(OUT, `${body}\n`, "utf8");
  console.log(
    `Wrote ${out.length - 1} unique tickets to ${path.relative(ROOT, OUT)} (skipped ${duplicates} duplicate rows, ${keyless} keyless rows)`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
