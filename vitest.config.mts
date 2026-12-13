import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  resolve: {
    alias: { "@": root, "server-only": `${root}tests/stubs/server-only.ts` },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    globalSetup: ["./tests/global-setup.ts"],
    fileParallelism: false,
    // The AI tests use a local mock provider on 127.0.0.1. JOB_SECRET is a
    // fixed test-only value so /api/jobs/* route tests can authorize calls
    // (lib/jobs/authorize.ts accepts JOB_SECRET, falling back to CRON_SECRET).
    env: { AI_ALLOW_PRIVATE_NETWORK: "1", JOB_SECRET: "test-only-job-secret-for-vitest" },
    coverage: {
      provider: "v8",
      include: ["lib/**/*.ts"],
      exclude: ["lib/mock/**"],
      reporter: ["text-summary"],
      // Ratchet calibrated 2026-12-13 (measured: lines 89.95, statements
      // 85.57, functions 87.8, branches 74.29): raise as coverage improves;
      // CI fails below these.
      thresholds: { lines: 85, functions: 82, branches: 69, statements: 80 },
    },
  },
});
