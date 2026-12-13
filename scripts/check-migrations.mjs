#!/usr/bin/env node
/**
 * Verifies the migration set is internally consistent:
 *  - every journal entry has a matching .sql file and snapshot,
 *  - every hand-written object in db/handwritten-migrations.json
 *    still exists in the migration file that defines it.
 * Non-monotonic journal timestamps are reported as warnings only: the
 * migrator follows array order, but humans/tooling sorting by `when`
 * would misorder (see 0031/0032).
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = path.join(root, "db", "migrations");
const metaDir = path.join(migrationsDir, "meta");

const errors = [];
const warnings = [];

const journal = JSON.parse(await readFile(path.join(metaDir, "_journal.json"), "utf8"));
const sqlFiles = (await readdir(migrationsDir)).filter((f) => f.endsWith(".sql")).sort();
const journalTags = journal.entries.map((e) => `${e.tag}.sql`);

for (const tag of journalTags) {
  if (!sqlFiles.includes(tag)) errors.push(`journal entry ${tag} has no migration file`);
}
for (const file of sqlFiles) {
  if (!journalTags.includes(file)) errors.push(`migration file ${file} is missing from the journal`);
}
for (const entry of journal.entries) {
  const snapshot = `${String(entry.idx).padStart(4, "0")}_snapshot.json`;
  try {
    await readFile(path.join(metaDir, snapshot), "utf8");
  } catch {
    errors.push(`journal idx ${entry.idx} (${entry.tag}) is missing snapshot ${snapshot}`);
  }
}
for (let i = 1; i < journal.entries.length; i++) {
  if (journal.entries[i].when < journal.entries[i - 1].when) {
    warnings.push(
      `journal timestamps are not monotonic at idx ${journal.entries[i].idx} (${journal.entries[i].tag}); array order is authoritative`,
    );
  }
}

const manifest = JSON.parse(await readFile(path.join(root, "db", "handwritten-migrations.json"), "utf8"));
const groups = ["extensions", "generated_columns", "gin_indexes_sql_only", "indexes_declared_in_schema", "trigger_functions"];
const fileCache = new Map();
async function migrationText(file) {
  if (!fileCache.has(file)) {
    fileCache.set(file, await readFile(path.join(migrationsDir, file), "utf8").catch(() => null));
  }
  return fileCache.get(file);
}
for (const group of groups) {
  for (const item of manifest[group] ?? []) {
    const text = await migrationText(item.file);
    if (text === null) {
      errors.push(`manifest ${group}/${item.name}: migration file ${item.file} not found`);
    } else if (!text.toLowerCase().includes(item.name.toLowerCase())) {
      errors.push(`manifest ${group}/${item.name}: not found in ${item.file}`);
    }
    if (item.schema) {
      const schemaText = await readFile(path.join(root, item.schema), "utf8").catch(() => null);
      if (schemaText === null || !schemaText.includes(item.name)) {
        errors.push(`manifest ${group}/${item.name}: not declared in ${item.schema}`);
      }
    }
  }
}

for (const warning of warnings) console.warn(`warning: ${warning}`);
if (errors.length > 0) {
  for (const error of errors) console.error(`error: ${error}`);
  process.exit(1);
}
console.log(`migration checks passed (${journal.entries.length} migrations, ${warnings.length} warning(s))`);
