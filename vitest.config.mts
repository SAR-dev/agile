import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  resolve: {
    alias: { "@": root },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["./tests/global-setup.ts"],
    fileParallelism: false,
    // The AI tests use a local mock provider on 127.0.0.1. JOB_SECRET is a
    // fixed test-only value so /api/jobs/* route tests can authorize calls
    // (lib/jobs/authorize.ts accepts JOB_SECRET, falling back to CRON_SECRET).
    env: { AI_ALLOW_PRIVATE_NETWORK: "1", JOB_SECRET: "test-only-job-secret-for-vitest" },
  },
});
