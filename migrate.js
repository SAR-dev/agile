#!/usr/bin/env node

require("dotenv").config();

const path = require("node:path");
const { drizzle } = require("drizzle-orm/node-postgres");
const { migrate } = require("drizzle-orm/node-postgres/migrator");
const { Pool } = require("pg");
const pino = require("pino");

const logger = pino({
  level: process.env.NODE_ENV === "test" ? "silent" : "info",
  redact: { paths: ["email", "token", "code", "password", "secret"], remove: true },
});

// Standalone scripts run outside Next.js, so they read the process environment directly.
// Prefer the session-mode (unpooled) URL when present: DDL through a
// transaction-mode pooler is unreliable.
const databaseUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || "postgres://postgres:dev@localhost:55432/app";
const migrationsFolder = path.join(__dirname, "db", "migrations");

async function main() {
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder });
    logger.info("migrations applied");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  logger.error({ err: error }, "migration failed");
  process.exitCode = 1;
});
