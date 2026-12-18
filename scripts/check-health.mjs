#!/usr/bin/env node
/**
 * Health ratchet: fails when code-health debt grows, never when it shrinks.
 *
 *   node scripts/check-health.mjs                  check against the baseline (CI)
 *   node scripts/check-health.mjs --report         print current numbers
 *   node scripts/check-health.mjs --update         lower the baseline to today's numbers
 *   node scripts/check-health.mjs --update --allow-increase   accept growth (a reviewer must read the baseline diff)
 *
 * Metrics are tracked per file in scripts/health-baseline.json. A file may keep
 * its current debt but may not add to it, and a file with no entry has no debt.
 * Zero dependencies on purpose, like scripts/check-migrations.mjs.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOTS = ["app", "components", "lib", "db"];
const SOURCE = /\.(ts|tsx)$/;
// Long on purpose: migrations, seed data, mock fixtures, type declarations, and the
// importer CLI, whose plain-text stdout IS its interface (the pino logger would wrap it in JSON).
const EXCLUDE = [
  /(^|\/)node_modules\//,
  /^db\/migrations\//,
  /^db\/seed-demo\.ts$/,
  /^lib\/mock\/data\//,
  /^lib\/import\/cli\.ts$/,
  /\.d\.ts$/,
];
const MAX_LINES = 300;
const BASELINE_FILE = "scripts/health-baseline.json";

/** Each metric returns a number for one file; only values above `floor` count as debt. */
const METRICS = {
  lines: {
    floor: MAX_LINES,
    describe: `lines (limit ${MAX_LINES})`,
    measure: (text) => text.split("\n").length - (text.endsWith("\n") ? 1 : 0),
  },
  consoleCalls: {
    floor: 0,
    describe: "console.log/debug calls (use logger)",
    measure: (text) => countLines(text, /\bconsole\.(log|debug)\(/),
  },
  rawHex: {
    floor: 0,
    describe: "raw hex colours (use design tokens)",
    measure: (text) => countLines(text, /#[0-9a-fA-F]{6}\b/),
  },
  anyType: {
    floor: 0,
    describe: "`any` types (use unknown and narrow)",
    measure: (text) => countLines(text, /:\s*any\b|\bas any\b|<any>/),
  },
  tsSuppressions: {
    floor: 0,
    describe: "@ts-ignore / @ts-expect-error",
    measure: (text) => countLines(text, /@ts-(ignore|expect-error)/),
  },
};

function countLines(text, pattern) {
  let count = 0;
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) continue;
    if (pattern.test(line)) count += 1;
  }
  return count;
}

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      yield* walk(full);
    } else yield full;
  }
}

function measureAll() {
  const result = Object.fromEntries(Object.keys(METRICS).map((name) => [name, {}]));
  for (const root of ROOTS) {
    if (!existsSync(root)) continue;
    for (const file of walk(root)) {
      const rel = file.split(path.sep).join("/");
      if (!SOURCE.test(rel) || EXCLUDE.some((pattern) => pattern.test(rel))) continue;
      const text = readFileSync(file, "utf8");
      for (const [name, metric] of Object.entries(METRICS)) {
        const value = metric.measure(text);
        if (value > metric.floor) result[name][rel] = value;
      }
    }
  }
  return result;
}

function sortedObject(object) {
  return Object.fromEntries(Object.entries(object).sort(([a], [b]) => a.localeCompare(b)));
}

function readBaseline() {
  if (!existsSync(BASELINE_FILE)) return Object.fromEntries(Object.keys(METRICS).map((name) => [name, {}]));
  return JSON.parse(readFileSync(BASELINE_FILE, "utf8"));
}

/** Growth and new debt, plus improvements, comparing one set of numbers to another. */
function compare(current, baseline) {
  const worse = [];
  const better = [];
  for (const name of Object.keys(METRICS)) {
    const now = current[name] ?? {};
    const before = baseline[name] ?? {};
    for (const [file, value] of Object.entries(now)) {
      const allowed = before[file] ?? METRICS[name].floor;
      if (value > allowed) worse.push({ name, file, allowed, value });
    }
    for (const [file, allowed] of Object.entries(before)) {
      const value = now[file] ?? METRICS[name].floor;
      if (value < allowed) better.push({ name, file, allowed, value });
    }
  }
  return { worse, better };
}

function printReport(current) {
  for (const [name, metric] of Object.entries(METRICS)) {
    const entries = Object.entries(current[name]).sort((a, b) => b[1] - a[1]);
    console.log(`\n${metric.describe}: ${entries.length} file(s)`);
    for (const [file, value] of entries.slice(0, 10)) console.log(`  ${String(value).padStart(5)}  ${file}`);
    if (entries.length > 10) console.log(`  ... and ${entries.length - 10} more`);
  }
}

function printWorse(worse) {
  const shown = worse.slice(0, 25);
  for (const item of shown) console.error(`  ${METRICS[item.name].describe}: ${item.file} ${item.allowed} -> ${item.value}`);
  if (worse.length > shown.length) console.error(`  ... and ${worse.length - shown.length} more`);
}

function writeBaseline(current) {
  const out = {};
  for (const name of Object.keys(METRICS)) out[name] = sortedObject(current[name]);
  writeFileSync(BASELINE_FILE, `${JSON.stringify(out, null, 2)}\n`);
}

const args = new Set(process.argv.slice(2));
const current = measureAll();

if (args.has("--report")) {
  printReport(current);
  process.exit(0);
}

if (!existsSync(BASELINE_FILE) && !args.has("--update")) {
  console.error(`No ${BASELINE_FILE} yet. Run \`node scripts/check-health.mjs --update\` once to record today's numbers.`);
  process.exit(1);
}

const baseline = readBaseline();
const { worse, better } = compare(current, baseline);

if (args.has("--update")) {
  // The first run has no baseline yet: everything counts as existing debt.
  const first = !existsSync(BASELINE_FILE);
  if (!first && worse.length > 0 && !args.has("--allow-increase")) {
    console.error("Refusing to raise the baseline. These got worse (fix them, or pass --allow-increase):");
    printWorse(worse);
    process.exit(1);
  }
  writeBaseline(current);
  console.log(`Baseline written to ${BASELINE_FILE} (${better.length} improvement(s), ${worse.length} increase(s)).`);
  process.exit(0);
}

if (worse.length > 0) {
  console.error("Code health got worse than the baseline:");
  printWorse(worse);
  console.error("\nFix these (split the file, use the logger or tokens), then re-run. See .claude/skills/code-health/SKILL.md.");
  process.exit(1);
}

if (better.length > 0) {
  console.log(
    `Code health improved in ${better.length} place(s). Run \`node scripts/check-health.mjs --update\` and commit the lower baseline.`,
  );
}
console.log("Code health check passed.");
