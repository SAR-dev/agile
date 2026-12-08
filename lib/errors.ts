export class NotFoundError extends Error {
  readonly code = "not_found";
  constructor(message = "Not found") {
    super(message);
    this.name = "NotFoundError";
  }
}

export class ForbiddenError extends Error {
  readonly code = "forbidden";
  constructor(message = "Forbidden") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export class ValidationError extends Error {
  readonly code = "validation";
  constructor(
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
    this.name = "ValidationError";
  }
}

/** Another writer got there first; the caller's text must be kept, not overwritten. */
export class ConflictError extends Error {
  readonly code = "conflict";
  constructor(message = "This record changed while you were editing it") {
    super(message);
    this.name = "ConflictError";
  }
}

export class RateLimitError extends Error {
  readonly code = "rate_limited";
  constructor(message = "Too many attempts, try again later") {
    super(message);
    this.name = "RateLimitError";
  }
}
