import type { Instrumentation } from "next";

/** Optional error reporting; see docs/runbook.md, "Error reporting". */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { env } = await import("@/lib/env");
  const { initErrorReporting } = await import("@/lib/jobs/error-reporting.mjs");
  initErrorReporting({ dsn: env.SENTRY_DSN, environment: env.NODE_ENV, runtime: "app" });
}

/** Errors Next.js catches itself. Caught-and-logged ones arrive through lib/logger.ts. */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError } = await import("@/lib/jobs/error-reporting.mjs");
  reportError(error, { tags: { route: context.routePath } });
};
