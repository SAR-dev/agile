/**
 * Importer entry point.
 *
 *   node cli.js import --source jira --input <csv-or-dir> --workspace <slug> [--dry-run]
 *
 * Jira CSV imports are implemented (Phase 3); other sources and the REST
 * stages are planned in docs/jira-confluence-migration.md.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { getCtx, loadCtxForUser } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { importConfluence } from "./import-confluence";
import { importJiraTickets, verifyJiraImport } from "./import-jira";
import type { JiraReadResult } from "./jira-model";
import type { NormalizedPage, NormalizedSpace } from "./normalized";
import { planJiraCsv, planSource } from "./plan";
import { formatPlan, writeReport } from "./report";
import { createAtlassianClient } from "./sources/atlassian";
import { htmlExportToNormalized, readConfluenceHtmlExport } from "./sources/confluence-html";
import { readConfluenceRest } from "./sources/confluence-rest";
import { readJiraCsv } from "./sources/jira-csv";
import { readJiraRest } from "./sources/jira-rest";
import type { ImportOptions, ImportPlan, ImportReport, ImportSource, ImportWarning } from "./types";
import { matchUsers, summariseMatches } from "./users";

const USAGE = [
  "Usage: node cli.js import --source jira|confluence --input <dir|csv> --workspace <slug> [options]",
  "",
  "Options:",
  "  --dry-run                 Plan only; write nothing",
  "  --create-users            Create users that do not exist yet",
  "  --fallback-user <email>   Author to use for unmappable users",
  "  --update                  Re-apply items whose source changed",
  "  --verify                  Reconcile against the fixture manifest after importing",
  "  --report-dir <dir>        Where to write import-report-<timestamp>.json (default: cwd)",
  "  --space-key <key>         Confluence space key for HTML exports (default: DOCS)",
  "  --user <email>            Run as this user (the CLI has no session); must be a workspace owner",
  "  --base-url <url>          Atlassian REST base URL (replaces --input)",
  "  --project <KEY>           Jira project key (required with --base-url for Jira)",
].join("\n");

export type ParsedArgs = Partial<ImportOptions> & {
  help?: boolean;
  reportDir?: string;
  spaceKey?: string;
  user?: string;
  baseUrl?: string;
  project?: string;
};

const FLAGS = new Set(["--dry-run", "--create-users", "--update", "--verify", "--help", "-h"]);
const VALUED = new Set([
  "--source",
  "--input",
  "--workspace",
  "--fallback-user",
  "--report-dir",
  "--space-key",
  "--user",
  "--base-url",
  "--project",
]);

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
    if (token === "--report-dir") parsed.reportDir = value;
    if (token === "--space-key") parsed.spaceKey = value;
    if (token === "--user") parsed.user = value;
    if (token === "--base-url") parsed.baseUrl = value;
    if (token === "--project") parsed.project = value;
  }
  return parsed;
}

/** A CSV file directly, or the CSV inside a staged fixture directory. */
async function csvInput(inputDir: string): Promise<string | null> {
  if (inputDir.toLowerCase().endsWith(".csv")) return readFile(inputDir, "utf8");
  return readFile(path.join(inputDir, "jira/csv/export.csv"), "utf8").catch(() => null);
}

async function manifestAt(inputDir: string): Promise<{ jira?: Record<string, number> } | null> {
  if (!inputDir || inputDir.toLowerCase().endsWith(".csv")) return null;
  return readFile(path.join(inputDir, "manifest.json"), "utf8")
    .then((raw) => JSON.parse(raw) as { jira?: Record<string, number> })
    .catch(() => null);
}

async function userIdFor(email: string): Promise<string> {
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email.trim().toLowerCase())).limit(1);
  if (!user) throw new Error(`No user with email ${email}`);
  return user.id;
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
  if (!args.source || !args.workspace || (!args.inputDir && !args.baseUrl)) {
    console.error("--source, --workspace and either --input or --base-url are required.");
    console.error(USAGE);
    return 2;
  }
  if (args.dryRun && !args.inputDir) {
    console.error("--dry-run reads an export, so it needs --input.");
    return 2;
  }
  // Empty for a REST import, which never reads from disk.
  const inputDir = args.inputDir ?? "";

  const startedAt = new Date();
  if (args.dryRun) {
    let plan: ImportPlan;
    try {
      plan = await planSource(args.source, inputDir);
    } catch (error) {
      if (args.source === "jira") {
        // A Jira CSV export has no staged JSON: plan from the CSV itself.
        const csvText = await csvInput(inputDir);
        if (!csvText) throw error;
        plan = planJiraCsv(readJiraCsv(csvText));
      } else {
        // A raw HTML export has no pages.json: plan from the export directory.
        const exported = await readConfluenceHtmlExport(path.join(inputDir, "confluence/html")).catch(() =>
          readConfluenceHtmlExport(inputDir),
        );
        plan = {
          counts: { pages: exported.pages.length, attachments: exported.pages.reduce((sum, page) => sum + page.attachments.length, 0) },
          warnings: exported.warnings,
          users: [],
        };
      }
    }
    const existing = await db.select({ id: users.id, email: users.email }).from(users);
    const matches = matchUsers(plan.users, existing);
    console.log(formatPlan({ counts: plan.counts, warnings: plan.warnings, users: summariseMatches(matches) }));
    console.log("\nDry run: nothing was written.");
    return 0;
  }

  const ctx = args.user ? await loadCtxForUser(await userIdFor(args.user)) : await getCtx();
  if (!ctx) {
    console.error("No identity: pass --user <email> (CLI) or sign in (web).");
    return 2;
  }

  if (args.source === "confluence") {
    const workspace = await workspaceService.getBySlugScoped(ctx, args.workspace).catch(() => null);
    if (!workspace) {
      console.error(`Workspace "${args.workspace}" not found for this user.`);
      return 2;
    }
    let normalized: { space: NormalizedSpace; pages: NormalizedPage[]; warnings: ImportWarning[] };
    if (args.baseUrl) {
      const client = createAtlassianClient({
        baseUrl: args.baseUrl,
        email: process.env.ATLASSIAN_EMAIL,
        token: process.env.ATLASSIAN_TOKEN,
      });
      normalized = await readConfluenceRest(client, args.spaceKey ?? "DOCS");
    } else {
      const exportRoot = path.join(inputDir, "confluence/html");
      const exported = await readConfluenceHtmlExport(exportRoot).catch(() => readConfluenceHtmlExport(inputDir));
      normalized = await htmlExportToNormalized(exported, args.spaceKey ?? "DOCS");
    }
    const outcome = await importConfluence(
      { ctx, workspace: { id: workspace.id, slug: workspace.slug, name: workspace.name }, update: args.update ?? false },
      normalized.space,
      normalized.pages,
    );
    outcome.warnings.unshift(...normalized.warnings);
    const report: ImportReport = {
      source: "confluence",
      workspace: workspace.slug,
      dryRun: false,
      startedAt: startedAt.toISOString(),
      finishedAt: new Date().toISOString(),
      counts: outcome.counts,
      warnings: outcome.warnings,
      errors: outcome.warnings
        .filter((warning) => warning.code.endsWith(".failed"))
        .map((warning) => ({ item: warning.item ?? "?", message: warning.message })),
    };
    const file = await writeReport(args.reportDir ?? process.cwd(), report);
    console.log(`Created ${outcome.created}, skipped ${outcome.skipped}, failed ${outcome.failed}. Report: ${file}`);
    return outcome.failed > 0 ? 1 : 0;
  }
  const workspace = await workspaceService.getBySlugScoped(ctx, args.workspace).catch(() => null);
  if (!workspace) {
    console.error(`Workspace "${args.workspace}" not found for this user.`);
    return 2;
  }

  let sourceResult: JiraReadResult;
  if (args.baseUrl) {
    if (!args.project) {
      console.error("--project <KEY> is required when importing Jira over REST.");
      return 2;
    }
    const client = createAtlassianClient({
      baseUrl: args.baseUrl,
      email: process.env.ATLASSIAN_EMAIL,
      token: process.env.ATLASSIAN_TOKEN,
    });
    sourceResult = await readJiraRest(client, args.project, { storyPointsField: process.env.JIRA_STORY_POINTS_FIELD });
  } else {
    const csvText = await csvInput(inputDir);
    if (!csvText) {
      console.error(`No Jira CSV found at ${inputDir}. Export tickets as CSV, pass a .csv file, or use --base-url.`);
      return 2;
    }
    sourceResult = readJiraCsv(csvText);
  }
  console.log(`Read ${sourceResult.tickets.length} tickets (${sourceResult.warnings.length} warnings).`);

  const outcome = await importJiraTickets(
    {
      ctx,
      workspace: { id: workspace.id, slug: workspace.slug, name: workspace.name },
      update: args.update ?? false,
      fallbackUserEmail: args.fallbackUser,
      createUsers: args.createUsers ?? false,
    },
    sourceResult,
  );
  const report: ImportReport = {
    source: "jira",
    workspace: workspace.slug,
    dryRun: false,
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    counts: outcome.counts,
    warnings: outcome.warnings,
    errors: outcome.warnings
      .filter((warning) => warning.code.endsWith(".failed"))
      .map((warning) => ({ item: warning.item ?? "?", message: warning.message })),
  };
  const file = await writeReport(args.reportDir ?? process.cwd(), report);
  console.log(`Created ${outcome.created}, skipped ${outcome.skipped}, failed ${outcome.failed}. Report: ${file}`);

  if (args.verify) {
    const manifest = await manifestAt(inputDir);
    const verified = await verifyJiraImport(workspace.id, sourceResult.projectKey);
    console.log(`Verify: ${verified.tickets} tickets and ${verified.comments} comments in ${sourceResult.projectKey}.`);
    if (manifest?.jira?.tickets !== undefined && verified.tickets < manifest.jira.tickets) {
      console.error(`Verify failed: expected at least ${manifest.jira.tickets} tickets.`);
      return 1;
    }
  }
  return outcome.failed > 0 ? 1 : 0;
}

// Runs when invoked as the CLI itself: through tsx (lib/import/cli.ts) or through
// the esbuild bundle (import.js) that `pnpm import:build` produces for callers who
// cannot load the source under --conditions=react-server. Importing this module
// from another script must not run it. Normalize separators so the check also
// matches Windows paths (C:\...\import.js).
const entryPoint = (process.argv[1] ?? "").replaceAll("\\", "/");
if (entryPoint.endsWith("lib/import/cli.ts") || entryPoint.endsWith("/import.js")) {
  runImport(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
