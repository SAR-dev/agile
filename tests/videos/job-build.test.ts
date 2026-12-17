import { execFileSync } from "node:child_process";
import { rm } from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");

afterAll(() => rm(path.join(root, "video-job.js"), { force: true }));

describe("pnpm video:build", () => {
  it("produces a bundle that loads in plain Node and exposes the job entry point", () => {
    execFileSync("pnpm", ["video:build"], { cwd: root });
    const script = 'const job = require("./video-job.js"); console.log(typeof job.handleVideoJobs); process.exit(0)';
    expect(execFileSync(process.execPath, ["-e", script], { cwd: root, encoding: "utf8" }).trim()).toBe("function");
  }, 60_000);
});
