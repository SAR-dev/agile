/**
 * Importer entry point. Phase 1 only plans: it reads a staged export, matches
 * users and prints counts without writing anything.
 *
 *   node cli.js import --source jira --input <dir> --workspace <slug> --dry-run
 *   pnpm import --source jira --input <dir> --workspace <slug> --dry-run
 */
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { planSource } from "./plan";
import { formatPlan } from "./report";
import type { ImportOptions, ImportSource } from "./types";
import { matchUsers, summariseMatches } from "./users";

const USAGE = [
  "Usage: node cli.js import --source jira|confluence --input <dir> --workspace <slug> [options]",
  "",
  "Options:",
  "  --dry-run                 Plan only; write nothing (required until the write stage ships)",
  "  --create-users            Create users that do not exist yet",
  "  --fallback-user <email>   Author to use for unmappable users",
  "  --update                  Re-apply items whose source changed",
  "  --verify                  Reconcile against the fixture manifest after importing",
].join("\n");

export type ParsedArgs = Partial<ImportOptions> & { help?: boolean };

const FLAGS = new Set(["--dry-run", "--create-users", "--update", "--verify", "--help", "-h"]);
const VALUED = new Set(["--source", "--input", "--workspace", "--fallback-user"]);

/** Strict `--flag value` parsing, same style as cli.js. */
export function parseImportArgs(argv: string[]): ParsedArgs {
  const parsed: ParsedArgs = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] ?? "";
    if (token === "--help" || token === "-h") return { help: true };
    if (FLAGS.has(token)) {
      if (token === "--dry-run") parsed.dryRun = true;
      if (token === "--create-users") parsed.createUsers = true;
      if (token === "--update") parsed.update = true;
      if (token === "--verify") parsed.verify = true;
      continue;
    }
    if (!VALUED.has(token)) throw new Error(`Unknown argument: ${token}`);
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`${token} needs a value`);
    index += 1;
    if (token === "--source") {
      if (value !== "jira" && value !== "confluence") throw new Error(`Unknown source: ${value}`);
      parsed.source = value as ImportSource;
    }
    if (token === "--input") parsed.inputDir = value;
    if (token === "--workspace") parsed.workspace = value;
    if (token === "--fallback-user") parsed.fallbackUser = value;
  }
  return parsed;
}

export async function runImport(argv: string[]): Promise<number> {
  let args: ParsedArgs;
  try {
    args = parseImportArgs(argv);
  } catch (error) {
    console.error((error as Error).message);
    console.error(USAGE);
    return 2;
  }
  if (args.help) {
    console.log(USAGE);
    return 0;
  }
  if (!args.source || !args.inputDir || !args.workspace) {
    console.error("--source, --input and --workspace are required.");
    console.error(USAGE);
    return 2;
  }

  const plan = await planSource(args.source, args.inputDir);
  const existing = await db.select({ id: users.id, email: users.email }).from(users);
  const matches = matchUsers(plan.users, existing);
  console.log(formatPlan({ counts: plan.counts, warnings: plan.warnings, users: summariseMatches(matches) }));

  if (!args.dryRun) {
    console.error("The write stage lands in Phase 3; run with --dry-run.");
    return 2;
  }
  console.log("\nDry run: nothing was written.");
  return 0;
}

if (process.argv[1]?.endsWith("lib/import/cli.ts")) {
  runImport(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
