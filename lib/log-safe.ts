/**
 * Errors are logged from a fixed list of properties. A failed query carries its
 * values (chat text, emails, token hashes) in the message, stack and `params`,
 * and an AI SDK error carries the whole prompt, so nothing is copied wholesale.
 */
type Fields = Record<string, unknown>;

const MAX_DEPTH = 4;
const COPIED = ["constraint", "table", "column", "schema", "routine", "severity", "statusCode", "key", "errno", "syscall", "digest"];

function safeMessage(error: Error & Fields, isDatabase: boolean): string {
  if (typeof error.query === "string" && "params" in error) return `Failed query: ${error.query}`;
  // PostgreSQL "data exception" messages quote the rejected value.
  if (isDatabase && String(error.code).startsWith("22")) return error.message.replace(/"[\s\S]*"/, '"?"');
  return error.message;
}

/** Only the frame lines after the original message, which may itself contain newlines. */
function frames(error: Error): string[] {
  const stack = error.stack ?? "";
  const at = stack.indexOf(error.message);
  if (at < 0) return [];
  return stack
    .slice(at + error.message.length)
    .split("\n")
    .filter((line) => /^\s+at /.test(line));
}

export function safeError(value: Error, depth = 0): Fields {
  const error = value as Error & Fields;
  const isDatabase = typeof error.severity === "string" && typeof error.code === "string";
  const type = error.constructor?.name ?? "Error";
  const message = safeMessage(error, isDatabase);
  const out: Fields = { type, name: error.name, message, stack: [`${type}: ${message}`, ...frames(error)].join("\n") };
  for (const field of COPIED) if (["string", "number"].includes(typeof error[field])) out[field] = error[field];
  // Not `code`: the logger redacts that name, which also means one-time login codes.
  if (typeof error.code === "string") out[isDatabase ? "sqlState" : "errorCode"] = error.code;
  if (depth < MAX_DEPTH) {
    if (error.cause instanceof Error) out.cause = safeError(error.cause, depth + 1);
    if (Array.isArray(error.errors)) out.errors = error.errors.filter((e) => e instanceof Error).map((e) => safeError(e, depth + 1));
  }
  return out;
}

/** One argument of a log call: an error, or an object holding errors under any name. */
export function safeLogArgument(argument: unknown): unknown {
  if (argument instanceof Error) return { err: safeError(argument) };
  if (typeof argument !== "object" || argument === null || Array.isArray(argument)) return argument;
  return Object.fromEntries(Object.entries(argument).map(([name, value]) => [name, value instanceof Error ? safeError(value) : value]));
}
