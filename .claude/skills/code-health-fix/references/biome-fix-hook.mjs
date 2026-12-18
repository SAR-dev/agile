#!/usr/bin/env node
/**
 * Claude Code PostToolUse hook: formats and lint-fixes each file Claude edits with Biome,
 * so style problems are fixed as the code is written instead of in a later cleanup pass.
 *
 * Reads the hook payload (JSON) from stdin. Exits 0 when there is nothing to do or the file is
 * clean, and exits 2 with Biome's remaining errors on stderr so Claude sees what it could not auto-fix.
 * It never blocks on its own failures (missing dependencies, unreadable payload, timeouts).
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const HANDLED = /\.(ts|tsx|js|jsx|mjs|cjs|mts|json|css)$/;
const IGNORED = /(^|\/)(node_modules|\.next|migrations|graphify-out)\//;

function readPayload() {
  try {
    return JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return null;
  }
}

const payload = readPayload();
const target = payload?.tool_input?.file_path;
if (typeof target !== "string") process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR ?? payload.cwd ?? process.cwd();
const relative = path.relative(root, path.resolve(root, target)).split(path.sep).join("/");
if (relative.startsWith("..") || !HANDLED.test(relative) || IGNORED.test(relative)) process.exit(0);

const biome = path.join(root, "node_modules", ".bin", "biome");
if (!existsSync(biome) || !existsSync(path.join(root, relative))) process.exit(0);

const run = spawnSync(biome, ["check", "--write", "--no-errors-on-unmatched", "--colors=off", relative], {
  cwd: root,
  encoding: "utf8",
  timeout: 20000,
});

if (run.error || run.status === 0 || run.status === null) process.exit(0);

const output = `${run.stdout}${run.stderr}`.trim().split("\n").slice(0, 40).join("\n");
console.error(`Biome could not auto-fix ${relative}. Fix these before moving on:\n${output}`);
process.exit(2);
