import en from "@/messages/en.json";

/** A catalog key under the `errors` namespace, with optional ICU values. */
export type MessageKey = { key: string; values?: Record<string, string | number> };
/** Plain text (legacy) or a key that `runAction()` translates into the request locale. */
export type ErrorInput = string | MessageKey;

type Normalised = { message: string; key?: string; values?: Record<string, string | number> };

/** English text for a key, so logs, the CLI, the worker and unit tests see English. */
export function englishErrorText(key: string): string {
  let node: unknown = en.errors;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return key;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : key;
}

function normalise(input: ErrorInput | undefined, fallback: string): Normalised {
  if (input === undefined) return { message: fallback };
  if (typeof input === "string") return { message: input };
  return { message: englishErrorText(input.key), key: input.key, values: input.values };
}

export class NotFoundError extends Error {
  readonly code = "not_found";
  readonly key?: string;
  readonly values?: Record<string, string | number>;
  constructor(input: ErrorInput = "Not found") {
    const { message, key, values } = normalise(input, "Not found");
    super(message);
    this.name = "NotFoundError";
    this.key = key;
    this.values = values;
  }
}

export class ForbiddenError extends Error {
  readonly code = "forbidden";
  readonly key?: string;
  readonly values?: Record<string, string | number>;
  constructor(input: ErrorInput = "Forbidden") {
    const { message, key, values } = normalise(input, "Forbidden");
    super(message);
    this.name = "ForbiddenError";
    this.key = key;
    this.values = values;
  }
}

export class ValidationError extends Error {
  readonly code = "validation";
  readonly key?: string;
  readonly values?: Record<string, string | number>;
  constructor(
    input: ErrorInput = "Validation failed",
    readonly fields: Record<string, string> = {},
  ) {
    const { message, key, values } = normalise(input, "Validation failed");
    super(message);
    this.name = "ValidationError";
    this.key = key;
    this.values = values;
  }
}

/** Another writer got there first; the caller's text must be kept, not overwritten. */
export class ConflictError extends Error {
  readonly code = "conflict";
  readonly key?: string;
  readonly values?: Record<string, string | number>;
  constructor(input: ErrorInput = "This record changed while you were editing it") {
    const { message, key, values } = normalise(input, "This record changed while you were editing it");
    super(message);
    this.name = "ConflictError";
    this.key = key;
    this.values = values;
  }
}

/** The AI provider (or the network in front of it) failed; maps to the `upstream` code. */
export class UpstreamError extends Error {
  readonly code = "upstream";
  readonly key?: string;
  readonly values?: Record<string, string | number>;
  constructor(input: ErrorInput = "The AI server is unavailable. Try again later.") {
    const { message, key, values } = normalise(input, "The AI server is unavailable. Try again later.");
    super(message);
    this.name = "UpstreamError";
    this.key = key;
    this.values = values;
  }
}

export class RateLimitError extends Error {
  readonly code = "rate_limited";
  readonly key?: string;
  readonly values?: Record<string, string | number>;
  constructor(input: ErrorInput = "Too many attempts, try again later") {
    const { message, key, values } = normalise(input, "Too many attempts, try again later");
    super(message);
    this.name = "RateLimitError";
    this.key = key;
    this.values = values;
  }
}
