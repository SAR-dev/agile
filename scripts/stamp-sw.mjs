#!/usr/bin/env node
/**
 * Stamps public/sw.js with the build version so every release or deploy ships a
 * byte-different service worker: the browser installs the new worker and it
 * drops the old caches.
 *
 * Runs from the `prebuild` script, so Docker (`pnpm build` in the image build,
 * version from the APP_VERSION build arg) and Vercel (`vercel-build` ->
 * `pnpm build`, version from VERCEL_GIT_COMMIT_SHA) share one code path. A plain
 * local `pnpm build` has no version set and leaves the file untouched.
 *
 * Version sources, first one wins: --version <value>, APP_VERSION,
 * VERCEL_GIT_COMMIT_SHA, GITHUB_SHA.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SW_FILE = path.join(ROOT, "public/sw.js");
const VERSION_LINE = /const VERSION = "([^"]*)";/;

/** The version to stamp, or "" when this build has none (plain local build). */
export function resolveVersion(argv, env) {
  const index = argv.indexOf("--version");
  const fromArg = index === -1 ? undefined : argv[index + 1];
  return (fromArg || env.APP_VERSION || env.VERCEL_GIT_COMMIT_SHA || env.GITHUB_SHA || "").trim();
}

/** Cache names are part of a URL-like key, so keep only safe characters (same rule as before in the Dockerfile). */
export function sanitizeVersion(version) {
  return version.trim().replace(/[^A-Za-z0-9._-]/g, "-");
}

/**
 * Returns the worker source with the VERSION line replaced and whether it
 * changed. Works on the `__APP_VERSION__` placeholder and on an already
 * stamped file, so repeated builds in one checkout stay correct.
 */
export function stampSw(source, version) {
  const stamped = sanitizeVersion(version);
  if (!stamped) throw new Error("stamp-sw: empty version");
  const match = source.match(VERSION_LINE);
  if (!match) throw new Error('stamp-sw: public/sw.js has no `const VERSION = "...";` line');
  if (match[1] === stamped) return { source, changed: false };
  return { source: source.replace(VERSION_LINE, `const VERSION = "${stamped}";`), changed: true };
}

function main() {
  const version = resolveVersion(process.argv.slice(2), process.env);
  if (!version) {
    console.log("stamp-sw: no APP_VERSION / VERCEL_GIT_COMMIT_SHA / GITHUB_SHA set, leaving sw.js unstamped");
    return;
  }
  const { source, changed } = stampSw(readFileSync(SW_FILE, "utf8"), version);
  if (!changed) {
    console.log(`stamp-sw: sw.js already stamped ${sanitizeVersion(version)}`);
    return;
  }
  writeFileSync(SW_FILE, source);
  console.log(`stamp-sw: stamped sw.js ${sanitizeVersion(version)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
