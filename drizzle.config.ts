import { defineConfig } from "drizzle-kit";

// Deliberately does not import lib/env: drizzle-kit loads this config in a
// plain Node context where env's `server-only` guard throws. Mirrors the
// standalone-script convention in migrate.js (read process.env directly).
export default defineConfig({
  dialect: "postgresql",
  schema: "./db/schema/*.ts",
  out: "./db/migrations",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://postgres:dev@localhost:55432/app",
  },
});
