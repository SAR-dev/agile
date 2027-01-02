/**
 * Optional error reporting to a Sentry-compatible server (self-hosted Bugsink
 * in Compose). Shared by the Next.js server and worker.js. Off without a DSN.
 * Only the error type, message and stack leave the process: no request data,
 * breadcrumbs, user or log fields.
 */
import * as Sentry from "@sentry/node";

const EMAIL = /[^\s@"'<>()]+@[^\s@"'<>()]+\.[^\s@"'<>()]+/g;

/** Drops failed-query values and email addresses. */
export function scrubText(text) {
  return String(text)
    .replace(/\nparams:[\s\S]*$/, "")
    .replace(EMAIL, "[email]");
}

function scrubEvent(event) {
  delete event.request;
  delete event.breadcrumbs;
  delete event.user;
  for (const value of event.exception?.values ?? []) if (value.value) value.value = scrubText(value.value);
  if (event.message) event.message = scrubText(event.message);
  return event;
}

export function initErrorReporting({ dsn, environment, runtime, unhandledRejections = "warn" }) {
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment,
    defaultIntegrations: false,
    integrations: [Sentry.onUncaughtExceptionIntegration(), Sentry.onUnhandledRejectionIntegration({ mode: unhandledRejections })],
    initialScope: { tags: { runtime } },
    beforeSend: scrubEvent,
  });
}

/** A copy holding only name, message and stack frames. */
function sanitized(error) {
  const original = String(error.message ?? "");
  // PostgreSQL "data exception" messages quote the rejected value.
  const isDataException = typeof error.severity === "string" && String(error.code).startsWith("22");
  const message = scrubText(isDataException ? original.replace(/"[\s\S]*"/, '"?"') : original);
  const stack = String(error.stack ?? "");
  const at = stack.indexOf(original);
  const frames = (at < 0 ? stack : stack.slice(at + original.length)).split("\n").filter((line) => /^\s+at /.test(line));
  const copy = new Error(message);
  copy.name = error.name || "Error";
  copy.stack = [`${copy.name}: ${message}`, ...frames].join("\n");
  return copy;
}

/** Never throws: reporting must not break the code that failed. */
export function reportError(error, { log, tags } = {}) {
  try {
    if (!Sentry.getClient()) return;
    const context = { tags, extra: log ? { log: scrubText(log) } : undefined };
    if (error && typeof error === "object") Sentry.captureException(sanitized(error), context);
    else Sentry.captureMessage(scrubText(log ?? error), { level: "error", tags });
  } catch {}
}

/** Reports a pino `error` or `fatal` call from its raw arguments. */
export function reportLogCall([first, second], transform = (error) => error) {
  try {
    if (!Sentry.getClient()) return;
    const error = first instanceof Error ? first : (first?.err ?? first?.error);
    const log = typeof first === "string" ? first : typeof second === "string" ? second : undefined;
    reportError(error instanceof Error ? transform(error) : undefined, { log: log ?? "Error logged without a message" });
  } catch {}
}

export async function flushErrorReporting(timeoutMs = 2000) {
  await Sentry.flush(timeoutMs).catch(() => false);
}
