#!/usr/bin/env node
/**
 * Runs a test command, then refreshes the README test-stats table regardless of
 * the command's exit status and forwards that status.
 *
 *   node scripts/run-with-stats.mjs test [--coverage] [-- ...]
 *   node scripts/run-with-stats.mjs e2e [-- ...]
 */
import { spawnSync } from "node:child_process";

const target = process.argv[2];
const passthrough = process.argv[3] === "--" ? process.argv.slice(4) : process.argv.slice(3);

let cmd;
if (target === "test") {
  cmd = ["pnpm", "exec", "vitest", "run", ...passthrough];
} else if (target === "e2e") {
  cmd = ["node", "--conditions=react-server", "./node_modules/playwright/cli.js", "test", ...passthrough];
} else {
  console.error("Usage: node scripts/run-with-stats.mjs <test|e2e> [-- extra args]");
  process.exit(2);
}

const result = spawnSync(cmd[0], cmd.slice(1), { stdio: "inherit", env: process.env });
const stats = spawnSync(process.execPath, ["scripts/test-stats.mjs"], { stdio: "inherit" });
if (stats.error) console.error(stats.error);
process.exit(result.status ?? 1);
